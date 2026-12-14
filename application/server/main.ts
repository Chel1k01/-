import "reflect-metadata";
import { resolve } from "node:path";
import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get,
  ForbiddenException, Header, HttpException, Module, NotFoundException, Param, ParseIntPipe, Patch, Post, Query, Req, Res, UnauthorizedException
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Prisma, type AuditAction, type Booking as StoredBooking } from "@prisma/client";
import express, { type Request, type Response } from "express";
import { bookingServiceName, movableStages, stages, type Booking, type JournalBooking } from "../shared/services";
import { authenticate, currentAccount, db, guestCookie, guestToken, passwordHash, readToken, seedDemoAccounts, signIn, signOut, verifyAdminCode, viewer } from "./auth";
import { checkCrmSection, CrmAccessController, requireCrmSection } from "./crm-access";
import { EstimatesController, lockBooking } from "./estimates";
import { FulfillmentController, seedDemoSupplier } from "./fulfillment";
import { AdminReportsController } from "./reports";
import { CommunicationsController, ReminderScheduler } from "./communications";
import { CustomersController, normalizedPhone } from "./customers";
import { availableTimes, canReserveTime, future, nearestTime, slotConflict, validDay, validTime } from "./slots";
import { StaffController } from "./staff";
import { CatalogController } from "./catalog";
import { checkPostAssignment, lockSchedule, OperatingController } from "./operating";
import { AuditController } from "./audit";
import { recordAudit, type AuditActor } from "./audit-log";
import { CustomerImportController } from "./customer-import";
import { QuestionsController } from "./questions";
import { ServiceReviewsController } from "./service-reviews";
import { PartsShopController } from "./parts-shop";
import { VehicleInstructionsController } from "./vehicle-instructions";
import { seedDemoWorkshop } from "./demo-workshop";
import { seedDemoCalendar } from "./demo-calendar";
import { seedDemoQuestions } from "./demo-questions";
import { importMaxBytes, importMime } from "../shared/admin";
import { publicSite } from "./public-site";

const serviceSelection = { select: { name: true } } as const;
const bookingInclude = { catalogService: serviceSelection, requestedServices: { orderBy: { position: "asc" as const } } };

function bookingView(record: Prisma.BookingGetPayload<{ include: typeof bookingInclude }>): Booking {
  const { id, service, catalogService, car, day, time, cancelledAt, stage, vehicleId, scheduleVersion, requestedServices } = record;
  return {
    id, service, car, day, time, stage, vehicleId, scheduleVersion, cancelled: Boolean(cancelledAt),
    serviceName: bookingServiceName(catalogService.name, requestedServices),
    ...(requestedServices.length ? { requestedServices: requestedServices.map(item => ({
      id: item.serviceId, name: item.name, workPrice: item.workPrice.toNumber(), partsPrice: item.partsPrice.toNumber(),
      durationMinutes: item.durationMinutes
    })) } : {})
  };
}

const mechanicSelection = { select: { id: true, name: true } } as const;
const assignmentInclude = { ...bookingInclude, servicePost: serviceSelection };
const journalInclude = {
  ...assignmentInclude, mechanic: mechanicSelection,
  estimates: { where: { additional: true }, take: 1, select: { id: true } }
} satisfies Prisma.BookingInclude;
const bookingPageSize = 100;

function selectedBooking(value: unknown) {
  if (typeof value !== "string") return undefined;
  const id = Number(value);
  return Number.isInteger(id) && id > 0 && id <= 2_147_483_647 ? id : undefined;
}

function assignmentView(record: Prisma.BookingGetPayload<{ include: typeof assignmentInclude }>) {
  return { ...bookingView(record), post: record.servicePost?.name ?? null, comment: record.comment, chatAvailable: record.accountId !== null };
}

function journalView(record: Prisma.BookingGetPayload<{ include: typeof journalInclude }>): JournalBooking {
  return {
    ...bookingView(record), customer: record.customer, phone: record.phone, comment: record.comment,
    post: record.servicePost?.name ?? null, postId: record.post,
    mechanic: record.mechanic, chatAvailable: record.accountId !== null, channel: record.channel,
    cancellable: !record.cancelledAt && !record.estimates.length && !["IN_WORK", "READY", "PAID", "CLOSED"].includes(record.stage)
  };
}

function workspaceRequested(view: unknown) {
  if (view === undefined) return false;
  if (view !== "workspace") throw new BadRequestException("Выберите доступный вид журнала.");
  return true;
}

function workspaceFilters(query: Record<string, unknown>, mechanicId?: number) {
  const { from, to, stage, before, q } = query;
  const filters = [Prisma.sql`TRUE`];
  if (mechanicId !== undefined) filters.push(Prisma.sql`b."mechanicId" = ${mechanicId} AND b."cancelledAt" IS NULL`);
  if ((from !== undefined && !validDay(from)) || (to !== undefined && !validDay(to))) {
    throw new BadRequestException("Укажите корректные даты визита.");
  }
  if (from && to && from > to) throw new BadRequestException("Начальная дата должна быть не позже конечной.");
  if (from) filters.push(Prisma.sql`b."day" >= ${from}`);
  if (to) filters.push(Prisma.sql`b."day" <= ${to}`);

  if (stage === "CANCELLED") {
    filters.push(Prisma.sql`b."cancelledAt" IS NOT NULL`);
  } else if (stage !== undefined) {
    if (typeof stage !== "string" || !Object.hasOwn(stages, stage)) {
      throw new BadRequestException("Выберите доступный статус заявки.");
    }
    filters.push(Prisma.sql`b."stage" = ${stage}::"BookingStage" AND b."cancelledAt" IS NULL`);
  }

  if (before !== undefined) {
    const cursor = typeof before === "string" && /^\d+$/.test(before) ? selectedBooking(before) : undefined;
    if (!cursor) throw new BadRequestException("Обновите список, чтобы продолжить просмотр.");
    filters.push(Prisma.sql`b."id" < ${cursor}`);
  }

  if (q !== undefined) {
    if (typeof q !== "string" || q.length > 120 || q.includes("\0")) {
      throw new BadRequestException("Поисковый запрос должен содержать не более 120 символов.");
    }
    const term = q.trim();
    if (term) {
      const like = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
      const number = /^([№#]\s*)?\d+$/.test(term) ? selectedBooking(term.replace(/^[№#]\s*/, "")) : undefined;
      // Local PostgreSQL uses the C locale. Use Unicode case matching for Russian names and plates.
      const matches = [
        Prisma.sql`b."car" COLLATE "und-x-icu" ILIKE ${like}`,
        Prisma.sql`svc."name" COLLATE "und-x-icu" ILIKE ${like}`,
        Prisma.sql`p."name" COLLATE "und-x-icu" ILIKE ${like}`,
        Prisma.sql`EXISTS (SELECT 1 FROM "BookingRequestedService" work WHERE work."bookingId" = b."id" AND work."name" COLLATE "und-x-icu" ILIKE ${like})`
      ];
      if (mechanicId === undefined) {
        const phone = normalizedPhone(term);
        matches.push(
          Prisma.sql`b."customer" COLLATE "und-x-icu" ILIKE ${like}`,
          Prisma.sql`b."phone" LIKE ${phone ? `%${phone}%` : like}`,
          Prisma.sql`v."plate" COLLATE "und-x-icu" ILIKE ${like}`
        );
      }
      if (number) matches.push(Prisma.sql`b."id" = ${number}`);
      filters.push(Prisma.sql`(${Prisma.join(matches, " OR ")})`);
    }
  }
  return Prisma.join(filters, " AND ");
}

async function bookingWorkspace<Include extends Prisma.BookingInclude, Row>(
  query: Record<string, unknown>, include: Include,
  view: (record: Prisma.BookingGetPayload<{ include: Include }>) => Row, mechanicId?: number
) {
  const scope = mechanicId === undefined ? {} : { mechanicId, cancelledAt: null };
  const where = workspaceFilters(query, mechanicId);
  const id = selectedBooking(query.booking);
  if (query.booking !== undefined && (typeof query.booking !== "string" || !/^\d+$/.test(query.booking) || !id)) {
    throw new BadRequestException("Укажите корректный номер заявки.");
  }
  const [page, selected] = await Promise.all([
    db.$transaction(async tx => {
      if (query.board === "recent") {
        const rows = await tx.$queryRaw<{ id: number; stage: string; total: number }[]>`
          WITH candidates AS (
            SELECT b."id", b."createdAt", CASE WHEN b."cancelledAt" IS NOT NULL THEN 'CANCELLED' ELSE b."stage"::text END AS stage
            FROM "Booking" b
            JOIN "PriceItem" svc ON svc."id" = b."service"
            LEFT JOIN "ServicePost" p ON p."id" = b."post"
            LEFT JOIN "Vehicle" v ON v."id" = b."vehicleId"
            WHERE ${where}
          ), ranked AS (
            SELECT "id", "createdAt", stage, COUNT(*) OVER (PARTITION BY stage)::int AS total,
              ROW_NUMBER() OVER (PARTITION BY stage ORDER BY "createdAt" DESC, "id" DESC) AS rank
            FROM candidates
          )
          SELECT "id", stage, total FROM ranked
          WHERE rank <= 4
          ORDER BY "createdAt" DESC, "id" DESC
        `;
        const records = await tx.booking.findMany({
          where: { ...scope, id: { in: rows.map(row => row.id) } }, include
        });
        const byId = new Map(records.map(record => [record.id, record]));
        const ordered = rows.map(row => view(byId.get(row.id)!));
        return { records: ordered, nextCursor: null, laneTotals: Object.fromEntries(rows.map(row => [row.stage, row.total])) };
      }
      const ids = await tx.$queryRaw<{ id: number }[]>`
        SELECT b."id" FROM "Booking" b
        JOIN "PriceItem" svc ON svc."id" = b."service"
        LEFT JOIN "ServicePost" p ON p."id" = b."post"
        LEFT JOIN "Vehicle" v ON v."id" = b."vehicleId"
        WHERE ${where}
        ORDER BY b."id" DESC
        LIMIT ${bookingPageSize + 1}
      `;
      const records = await tx.booking.findMany({
        where: { ...scope, id: { in: ids.slice(0, bookingPageSize).map(record => record.id) } },
        orderBy: { id: "desc" }, include
      });
      return {
        records: records.map(view),
        nextCursor: ids.length > bookingPageSize ? ids[bookingPageSize - 1].id : null
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }),
    id ? db.booking.findFirst({ where: { ...scope, id }, include }) : null
  ]);
  return { ...page, selected: selected ? view(selected) : null };
}

function field(body: Record<string, unknown> | undefined, name: string, limit: number, optional = false) {
  const raw = body?.[name];
  const value = typeof raw === "string" ? raw.trim() : "";
  if ((!optional && !value) || value.length > limit) {
    throw new BadRequestException("Проверьте данные формы.");
  }
  return value;
}

function readVisitEdit(body: Record<string, unknown>) {
  const day = field(body, "day", 10);
  const time = field(body, "time", 5);
  const version = body.version;
  const reason = field(body, "reason", 300);
  if (!validDay(day) || !validTime(time) || typeof version !== "number" || !Number.isInteger(version) || version < 0) {
    throw new BadRequestException("Укажите корректную дату и время.");
  }
  return { day, time, version, reason };
}

type VisitEdit = ReturnType<typeof readVisitEdit>;

function requestedVisitEdit(body: Record<string, unknown>) {
  return body.day !== undefined || body.time !== undefined ? readVisitEdit(body) : undefined;
}

async function prepareStageVisit(tx: Prisma.TransactionClient, visit: StoredBooking, edit?: VisitEdit) {
  if (!edit) return undefined;
  if (visit.scheduleVersion !== edit.version) throw new ConflictException("Время визита уже изменилось. Обновите заявку.");
  if (visit.day === edit.day && visit.time === edit.time) return undefined;
  const key = `${edit.day} ${edit.time}`;
  if (!await canReserveTime(tx, edit.day, edit.time) || await tx.booking.findUnique({ where: { reserved: key }, select: { id: true } })) {
    throw new ConflictException("Выбранное время уже недоступно. Обновите список свободных интервалов.");
  }
  return { day: edit.day, time: edit.time, reserved: visit.reserved === null ? null : key, scheduleVersion: { increment: 1 } };
}

async function recordVisitEdit(tx: Prisma.TransactionClient, visit: StoredBooking,
  { day, time, reason }: VisitEdit, actor: AuditActor | null, nextMechanicId = visit.mechanicId) {
  const now = new Date();
  await tx.bookingReschedule.create({
    data: { bookingId: visit.id, actorId: actor?.id, fromDay: visit.day, fromTime: visit.time, toDay: day, toTime: time, reason, createdAt: now }
  });
  const recipients = [...new Set([visit.accountId, visit.mechanicId, nextMechanicId])].filter((recipient): recipient is number => recipient !== null);
  if (recipients.length) await tx.notification.createMany({
    data: recipients.map(recipientId => ({ recipientId, bookingId: visit.id, kind: "RESCHEDULED", visitDay: day, visitTime: time, createdAt: now }))
  });
  await recordAudit(tx, actor, "BOOKING_RESCHEDULED", { bookingId: visit.id });
}

async function stageTransaction<T>(edit: VisitEdit | undefined, operation: (tx: Prisma.TransactionClient) => Promise<T>) {
  try {
    return await db.$transaction(operation);
  } catch (error) {
    if (edit && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw await slotConflict(edit.day, edit.time, "Это время уже занято. Выберите другой интервал.");
    }
    throw error;
  }
}

function cardId(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 2_147_483_647) {
    throw new BadRequestException("Выберите карточку клиента и автомобиль.");
  }
  return value;
}

function workIds(body: Record<string, unknown> | undefined): string[] {
  const selection = body?.services;
  if (selection === undefined) return [field(body, "service", 40)];
  if (!Array.isArray(selection) || selection.length < 1 || selection.length > 20 ||
      selection.some(id => typeof id !== "string" || !id || id.length > 40 || id !== id.trim() || id.includes("\0"))) {
    throw new BadRequestException("Выберите от одной до 20 работ из прайс-листа.");
  }
  if (new Set(selection).size !== selection.length) throw new BadRequestException("В наборе есть повторяющиеся работы.");
  if (body?.service !== undefined && body.service !== selection[0]) throw new BadRequestException("Проверьте выбранный набор работ.");
  return selection;
}

async function reserve(body: Record<string, unknown> | undefined,
  details: Omit<Prisma.BookingUncheckedCreateInput, "service" | "comment" | "day" | "time" | "reserved" | "requestedServices">, actor: AuditActor | null) {
  const serviceIds = workIds(body);
  const service = serviceIds[0];
  const comment = field(body, "comment", 500, true);
  const day = field(body, "day", 10);
  const time = field(body, "time", 5);
  if (!validDay(day) || !validTime(time)) {
    throw new BadRequestException("Проверьте услугу, дату и время.");
  }
  if (!future(day, time)) throw await slotConflict(day, time, "Это время уже недоступно.");
  try {
    const booking = await db.$transaction(async tx => {
      await lockSchedule(tx);
      if (!await canReserveTime(tx, day, time)) return null;
      const available = await tx.$queryRaw<{ id: string; name: string; price: Prisma.Decimal; publicPartsPrice: Prisma.Decimal; durationMinutes: number | null }[]>`
        SELECT "id", "name", "price", "publicPartsPrice", "durationMinutes" FROM "PriceItem"
        WHERE "id" IN (${Prisma.join(serviceIds)}) AND "kind" = 'WORK' AND "active"
        ORDER BY "id" FOR SHARE
      `;
      const byId = new Map(available.map(item => [item.id, item]));
      const requestedServices = serviceIds.map((id, position) => {
        const item = byId.get(id);
        if (!item) throw new BadRequestException("Одна из выбранных работ недоступна. Обновите прайс-лист.");
        return { serviceId: id, position, name: item.name, workPrice: item.price, partsPrice: item.publicPartsPrice, durationMinutes: item.durationMinutes };
      });
      const created = await tx.booking.create({
        data: {
          ...details, service, comment, day, time, reserved: `${day} ${time}`,
          requestedServices: body?.services === undefined ? undefined : { create: requestedServices }
        },
        include: bookingInclude
      });
      await recordAudit(tx, actor, "BOOKING_CREATED", { bookingId: created.id });
      return bookingView(created);
    });
    if (!booking) throw await slotConflict(day, time, "На это время запись недоступна по графику сервиса.");
    return booking;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw await slotConflict(day, time, "Это время уже занято. Выберите другой интервал.");
    }
    throw error;
  }
}

function vehicleName(vehicle: { make: string; model: string; plate: string | null }) {
  return [`${vehicle.make} ${vehicle.model}`, vehicle.plate].filter(Boolean).join(" · ");
}

async function bookingScope(request: Request) {
  const account = await currentAccount(request);
  const guest = readToken(request, guestCookie);
  const staff = account?.role === "RECEPTIONIST" || account?.role === "ADMIN";
  if (staff) await checkCrmSection(account, "journal");
  const where = staff ? {} : account?.role === "CLIENT" ? { accountId: account.id }
    : !account && guest ? { owner: guest, accountId: null } : null;
  return { staff, where, actor: account };
}

const reviewableVisit = { cancelledAt: null, stage: { in: ["PAID", "CLOSED"] } } satisfies Prisma.BookingWhereInput;

@Controller()
class BookingsController {
  @Get("account")
  async account(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    const account = await currentAccount(request);
    return { account: account ? await viewer(account) : null };
  }

  @Post("account/register")
  async register(@Body() body: Record<string, unknown>, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const name = field(body, "name", 70);
    const email = field(body, "email", 254).toLowerCase();
    const password = body?.password;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password !== "string" || password.length < 8 || password.length > 128 || body.consent !== true) {
      throw new BadRequestException("Укажите электронную почту, пароль от 8 символов и подтвердите согласие.");
    }
    try {
      const account = await db.account.create({ data: { email, name, roles: ["CLIENT"], password: await passwordHash(password), consentAt: new Date() } });
      return signIn(account, request, response, "CLIENT", "REGISTER");
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("Эта почта уже зарегистрирована.");
      }
      throw error;
    }
  }

  @Post("account/login")
  async login(@Body() body: Record<string, unknown>, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const email = field(body, "email", 254).toLowerCase();
    const password = body?.password;
    if (typeof password !== "string" || password.length > 128) throw new BadRequestException("Укажите пароль.");
    let account;
    try {
      account = await authenticate(email, password);
      if (account.role === "ADMIN") await verifyAdminCode(account, body.otp);
    } catch (error) {
      if (error instanceof HttpException && [401, 429].includes(error.getStatus())) await recordAudit(db, null, "LOGIN_REJECTED");
      throw error;
    }
    return signIn(account, request, response);
  }

  @Post("account/logout")
  logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return signOut(request, response);
  }

  @Post("account/switch-role")
  async switchRole(@Body() body: Record<string, unknown>, @Req() request: Request,
    @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    const account = await currentAccount(request);
    if (!account) throw new UnauthorizedException("Войдите в учётную запись.");
    const role = account.roles.find(assigned => assigned === body?.role);
    if (!role) throw new ForbiddenException("У вас нет доступа к этой роли.");
    if (role === account.role) return viewer(account);
    if (role === "ADMIN") {
      const password = body?.password;
      if (typeof password !== "string" || !password || password.length > 128) {
        throw new BadRequestException("Введите пароль для перехода в роль администратора.");
      }
      const verified = await authenticate(account.email, password);
      await verifyAdminCode(verified, body.otp);
      return signIn(verified, request, response, role, "ROLE_SWITCH");
    }
    return signIn(account, request, response, role, "ROLE_SWITCH");
  }

  @Get("journal")
  async journal(@Query() query: Record<string, unknown>, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    const account = await currentAccount(request);
    if (!account) throw new UnauthorizedException("Войдите в учётную запись.");
    if (account.role !== "RECEPTIONIST" && account.role !== "ADMIN") throw new ForbiddenException("Журнал доступен мастеру-приёмщику.");
    await checkCrmSection(account, "journal");
    if (workspaceRequested(query.view)) return bookingWorkspace(query, journalInclude, journalView);
    const records = await db.booking.findMany({ orderBy: { id: "desc" }, take: bookingPageSize, include: journalInclude });
    const id = selectedBooking(query.booking);
    if (id && !records.some(record => record.id === id)) {
      const selected = await db.booking.findUnique({ where: { id }, include: journalInclude });
      if (selected) records.unshift(selected);
    }
    return records.map(journalView);
  }

  @Get("mechanics")
  async mechanics(@Req() request: Request) {
    const account = await currentAccount(request);
    if (!account) throw new ForbiddenException();
    await checkCrmSection(account, account.role === "ADMIN" ? ["journal", "posts"] : "posts");
    return db.account.findMany({ where: { roles: { has: "MECHANIC" }, active: true }, ...mechanicSelection, orderBy: { name: "asc" } });
  }

  @Get("assignments")
  async assignments(@Query() query: Record<string, unknown>, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    const account = await currentAccount(request);
    if (account?.role !== "MECHANIC") throw new ForbiddenException();
    await checkCrmSection(account, "journal");
    const where = { mechanicId: account.id, cancelledAt: null };
    if (workspaceRequested(query.view)) return bookingWorkspace(query, assignmentInclude, assignmentView, account.id);
    const records = await db.booking.findMany({
      where, orderBy: [{ day: "asc" }, { time: "asc" }], take: bookingPageSize, include: assignmentInclude
    });
    const id = selectedBooking(query.booking);
    if (id && !records.some(record => record.id === id)) {
      const selected = await db.booking.findFirst({ where: { ...where, id }, include: assignmentInclude });
      if (selected) records.unshift(selected);
    }
    return records.map(assignmentView);
  }

  @Patch("bookings/:id/stage")
  async stage(@Param("id", ParseIntPipe) id: number, @Body() body: Record<string, unknown>, @Req() request: Request) {
    const account = await currentAccount(request);
    if (!account) throw new UnauthorizedException();
    await checkCrmSection(account, "journal");
    const where: Prisma.BookingWhereInput = { id, cancelledAt: null };
    let data: Prisma.BookingUncheckedUpdateManyInput;
    let action: AuditAction;
    switch (body?.action) {
      case "confirm": {
        if (account.role !== "RECEPTIONIST" && account.role !== "ADMIN") throw new ForbiddenException();
        const edit = requestedVisitEdit(body);
        if (edit) return stageTransaction(edit, async tx => {
          await lockSchedule(tx);
          const visit = await lockBooking(tx, id, { ...where, stage: "NEW" });
          if (!visit) throw new ConflictException("Заявка недоступна для подтверждения. Обновите список.");
          const shifted = await prepareStageVisit(tx, visit, edit);
          await tx.booking.update({ where: { id }, data: { stage: "CONFIRMED", ...shifted } });
          if (shifted) await recordVisitEdit(tx, visit, edit, account);
          await recordAudit(tx, account, "BOOKING_CONFIRMED", { bookingId: id });
          return { updated: true };
        });
        where.stage = "NEW";
        data = { stage: "CONFIRMED" };
        action = "BOOKING_CONFIRMED";
        break;
      }
      case "assign": {
        if (account.role !== "ADMIN") throw new ForbiddenException();
        const { mechanicId, postId, post } = body;
        const selectedPost = postId ?? post;
        if (typeof mechanicId !== "number" || !Number.isInteger(mechanicId) || mechanicId < 1 || mechanicId > 2_147_483_647 ||
            typeof selectedPost !== "string" || !selectedPost || selectedPost.length > 80) {
          throw new BadRequestException("Выберите механика и пост.");
        }
        const edit = requestedVisitEdit(body);
        return stageTransaction(edit, async tx => {
          await lockSchedule(tx);
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(90426, 2)`;
          const visit = await lockBooking(tx, id, { ...where, stage: { in: ["CONFIRMED", "ASSIGNED"] } });
          if (!visit) throw new ConflictException("Заявка недоступна для назначения. Обновите список.");
          await tx.$queryRaw`SELECT "id" FROM "Account" WHERE "id" = ${mechanicId} FOR SHARE`;
          if (!await tx.account.findFirst({ where: { id: mechanicId, roles: { has: "MECHANIC" }, active: true }, select: { id: true } })) {
            throw new BadRequestException("Доступный механик не найден.");
          }
          const [target] = await tx.$queryRaw<{ id: string }[]>`
            SELECT "id" FROM "ServicePost"
            WHERE "active" AND ("id" = ${selectedPost} OR (${postId === undefined} AND "name" = ${selectedPost}))
            ORDER BY ("id" = ${selectedPost}) DESC LIMIT 1 FOR SHARE
          `;
          if (!target) throw new BadRequestException("Выбранный пост недоступен для назначения.");
          const shifted = await prepareStageVisit(tx, visit, edit);
          await checkPostAssignment(tx, target.id, mechanicId, shifted ? { id, day: shifted.day, time: shifted.time } : visit);
          await tx.booking.update({ where: { id }, data: { stage: "ASSIGNED", mechanicId, post: target.id, ...shifted } });
          if (shifted && edit) await recordVisitEdit(tx, visit, edit, account, mechanicId);
          await recordAudit(tx, account, "BOOKING_ASSIGNED", { bookingId: id });
          return { updated: true };
        });
      }
      case "diagnose":
        if (account.role !== "MECHANIC" && account.role !== "ADMIN") throw new ForbiddenException();
        where.mechanicId = account.role === "MECHANIC" ? account.id : { not: null };
        where.stage = "ASSIGNED";
        data = { stage: "DIAGNOSIS" };
        action = "DIAGNOSIS_STARTED";
        break;
      case "start":
        if (account.role !== "MECHANIC" && account.role !== "ADMIN") throw new ForbiddenException();
        where.mechanicId = account.role === "MECHANIC" ? account.id : { not: null };
        where.stage = "WAITING_REPAIR";
        data = { stage: "IN_WORK" };
        action = "WORK_STARTED";
        break;
      case "complete":
        if (account.role !== "MECHANIC" && account.role !== "ADMIN") throw new ForbiddenException();
        if (account.role === "MECHANIC") where.mechanicId = account.id;
        where.stage = "IN_WORK";
        data = { stage: "READY" };
        action = "WORK_FINISHED";
        break;
      case "close":
        if (account.role !== "ADMIN") throw new ForbiddenException();
        where.stage = "PAID";
        data = { stage: "CLOSED" };
        action = "BOOKING_CLOSED";
        break;
      default:
        throw new BadRequestException("Неизвестное действие.");
    }
    return db.$transaction(async tx => {
      const result = await tx.booking.updateMany({ where, data });
      if (!result.count) throw new ConflictException("Заявка недоступна для этого действия. Обновите список.");
      await recordAudit(tx, account, action, { bookingId: id });
      return { updated: true };
    });
  }

  @Get("health")
  async health() {
    await db.$queryRaw`SELECT 1`;
    return { status: "ok" };
  }

  @Get("slots")
  @Header("Cache-Control", "no-store")
  async slots(@Query("day") day: unknown, @Query("details") details: string) {
    const slots = await availableTimes(day);
    return details === "1" ? slots : slots.times;
  }

  @Get("slots/nearest")
  async nearest(@Query("day") day: unknown, @Query("time") time: unknown) {
    return { nearest: await nearestTime(day, time) };
  }

  @Get("bookings")
  async list(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    const account = await currentAccount(request);
    if (account && account.role !== "CLIENT") return [];
    const where = account ? { accountId: account.id } : { owner: guestToken(request, response), accountId: null };
    return (await db.booking.findMany({ where, orderBy: { id: "desc" }, include: bookingInclude })).map(bookingView);
  }

  @Get("reviews/eligible")
  @Header("Cache-Control", "no-store")
  async eligibleReviews(@Req() request: Request) {
    const { where, actor } = await bookingScope(request);
    if (!where || actor?.role !== "CLIENT") return [];
    const records = await db.booking.findMany({
      where: { ...where, ...reviewableVisit, review: null }, orderBy: { id: "desc" }, include: bookingInclude
    });
    return records.map(bookingView);
  }

  @Post("reviews")
  async submitReview(@Body() body: Record<string, unknown> | undefined, @Req() request: Request) {
    const { where, actor } = await bookingScope(request);
    if (!where || actor?.role !== "CLIENT") throw new ForbiddenException("Войдите в личный кабинет, чтобы оставить отзыв.");
    const { bookingId, rating } = body ?? {};
    if (typeof bookingId !== "number" || !Number.isInteger(bookingId) || bookingId < 1 || bookingId > 2_147_483_647) {
      throw new BadRequestException("Выберите завершённый визит.");
    }
    if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new BadRequestException("Оцените визит от 1 до 5.");
    }
    if (body?.text !== undefined && typeof body.text !== "string") throw new BadRequestException("Проверьте текст отзыва.");
    const text = field(body, "text", 2000, true);
    try {
      return await db.$transaction(async tx => {
        const booking = await lockBooking(tx, bookingId, where);
        if (!booking || booking.cancelledAt || (booking.stage !== "PAID" && booking.stage !== "CLOSED")) {
          throw new NotFoundException("Завершённый визит не найден.");
        }
        return tx.bookingReview.create({ data: { bookingId, rating, text }, select: { bookingId: true, rating: true } });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("Отзыв о визите уже отправлен.");
      }
      throw error;
    }
  }

  @Post("bookings")
  async book(@Body() body: Record<string, unknown> | undefined, @Req() request: Request) {
    const account = await currentAccount(request);
    if (account && account.role !== "CLIENT") throw new ForbiddenException("Для онлайн-записи войдите как клиент.");
    const token = account ? "" : readToken(request, guestCookie);
    if (token === undefined) throw new BadRequestException("Обновите страницу и разрешите cookies для сайта.");
    const profile = account ? await db.customer.findUnique({ where: { accountId: account.id } }) : null;
    if (body?.vehicleId !== undefined && body.vehicleId !== null) {
      const id = cardId(body.vehicleId);
      if (!profile) throw new ForbiddenException("Войдите как владелец автомобиля.");
      const vehicle = await db.vehicle.findFirst({ where: { id, customerId: profile.id } });
      if (!vehicle) throw new NotFoundException("Автомобиль не найден.");
      const phone = profile.phone ?? normalizedPhone(field(body, "phone", 24, true));
      if (!phone) throw new BadRequestException("Укажите телефон в карточке клиента или в форме записи.");
      return reserve(body, {
        owner: token, accountId: account?.id, customerId: profile.id, vehicleId: id,
        customer: profile.name, phone, car: vehicleName(vehicle)
      }, account);
    }
    const phone = normalizedPhone(field(body, "phone", 24));
    if (!phone) throw new BadRequestException("Укажите корректный телефон.");
    return reserve(body, {
      owner: token, accountId: account?.id, customerId: profile?.id,
      customer: field(body, "customer", 70), phone, car: field(body, "car", 80)
    }, account);
  }

  @Post("bookings/manual")
  async bookManually(@Body() body: Record<string, unknown> | undefined, @Req() request: Request) {
    const staff = await requireCrmSection(request, "manualBooking");
    const customerId = cardId(body?.customerId);
    const id = cardId(body?.vehicleId);
    const channel = body?.channel;
    if (channel !== "PHONE" && channel !== "MESSENGER" && channel !== "IN_PERSON") {
      throw new BadRequestException("Укажите, как обратился клиент.");
    }
    const vehicle = await db.vehicle.findFirst({ where: { id, customerId }, include: { customer: true } });
    if (!vehicle) throw new NotFoundException("Автомобиль не найден в карточке клиента.");
    if (!vehicle.customer.phone) throw new BadRequestException("Добавьте телефон в карточку клиента.");
    return reserve(body, {
      owner: "", accountId: vehicle.customer.accountId, customerId, vehicleId: id, createdById: staff.id,
      customer: vehicle.customer.name, phone: vehicle.customer.phone, car: vehicleName(vehicle), channel
    }, staff);
  }

  @Delete("bookings/:id")
  async cancel(@Param("id", ParseIntPipe) id: number, @Req() request: Request, @Body() body: Record<string, unknown>) {
    const { where, staff, actor } = await bookingScope(request);
    if (!where) throw new NotFoundException("Заявка не найдена.");
    return db.$transaction(async tx => {
      const booking = await lockBooking(tx, id, where);
      if (!booking) throw new NotFoundException("Заявка не найдена.");
      if (!staff && !future(booking.day, booking.time)) throw new ConflictException("Время визита уже наступило.");
      if (booking.cancelledAt) return { cancelled: true };
      const reason = field(body, "reason", 300);
      const result = await tx.booking.updateMany({
        where: { id, cancelledAt: null, stage: { notIn: ["IN_WORK", "READY", "PAID", "CLOSED"] }, estimates: { none: { additional: true } } },
        data: { cancelledAt: new Date(), cancelReason: reason, reserved: null }
      });
      if (!result.count) throw new ConflictException("Состояние заявки изменилось. Обновите список.");
      await recordAudit(tx, actor, "BOOKING_CANCELLED", { bookingId: id });
      return { cancelled: true };
    });
  }

  @Get("bookings/:id/reschedules")
  async rescheduleHistory(@Param("id", ParseIntPipe) id: number, @Req() request: Request,
    @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    const { where } = await bookingScope(request);
    if (!where || !await db.booking.findFirst({ where: { id, ...where }, select: { id: true } })) {
      throw new NotFoundException("Заявка не найдена.");
    }
    return db.bookingReschedule.findMany({
      where: { bookingId: id }, orderBy: { id: "desc" },
      select: { id: true, fromDay: true, fromTime: true, toDay: true, toTime: true, reason: true }
    });
  }

  @Patch("bookings/:id/reschedule")
  async reschedule(@Param("id", ParseIntPipe) id: number, @Req() request: Request, @Body() body: Record<string, unknown>) {
    const { where, staff, actor } = await bookingScope(request);
    if (!where) throw new NotFoundException("Заявка не найдена.");
    const edit = readVisitEdit(body);
    const { day, time, version } = edit;
    try {
      const result = await db.$transaction(async tx => {
        await lockSchedule(tx);
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(90426, 2)`;
        const booking = await lockBooking(tx, id, where);
        if (!booking) throw new NotFoundException("Заявка не найдена.");
        if (booking.cancelledAt || !movableStages.includes(booking.stage) || (!staff && !future(booking.day, booking.time))) {
          throw new ConflictException("Заявку можно перенести до начала диагностики. Клиент может перенести только предстоящий визит.");
        }
        if (booking.scheduleVersion !== version) {
          throw new ConflictException("Время визита уже изменилось. Обновите заявку.");
        }
        if (day === booking.day && time === booking.time) throw new BadRequestException("Выберите другое время.");
        if (!await canReserveTime(tx, day, time)) return null;
        if (booking.stage === "ASSIGNED" && booking.post !== null && booking.mechanicId !== null) {
          await checkPostAssignment(tx, booking.post, booking.mechanicId, { id, day, time });
        }

        const updated = await tx.booking.update({
          where: { id }, data: { day, time, reserved: `${day} ${time}`, scheduleVersion: { increment: 1 } },
          include: bookingInclude
        });
        await recordVisitEdit(tx, booking, edit, actor);
        return bookingView(updated);
      });
      if (!result) throw await slotConflict(day, time, "Это время уже недоступно.");
      return result;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw await slotConflict(day, time, "Это время уже занято. Выберите другой интервал.");
      }
      throw error;
    }
  }
}

@Module({
  controllers: [BookingsController, CatalogController, OperatingController, EstimatesController, FulfillmentController, AdminReportsController, CommunicationsController, CustomersController, StaffController, AuditController, CustomerImportController, QuestionsController, ServiceReviewsController, PartsShopController, VehicleInstructionsController, CrmAccessController],
  providers: [ReminderScheduler]
})
class AppModule {}

export async function run() {
  await seedDemoAccounts();
  await seedDemoSupplier();
  await seedDemoWorkshop();
  await seedDemoCalendar();
  await seedDemoQuestions();
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  app.enableShutdownHooks();
  app.setGlobalPrefix("api");
  const standardJson = express.json();
  const attachmentJson = express.json({ limit: "4mb" });
  const importFile = express.raw({ type: importMime, limit: importMaxBytes, inflate: false });
  app.use((request: Request, response: Response, next: () => void) => {
    const fileUpload = request.method === "POST" && /^\/api\/customer-import\/?$/.test(request.path);
    const withPhotos = (request.method === "POST" && /^\/api\/(?:bookings\/\d+\/(?:estimates|chat)|service-reviews|customers\/\d+\/vehicles)\/?$/.test(request.path))
      || (request.method === "PATCH" && /^\/api\/vehicles\/\d+\/?$/.test(request.path));
    const parse = fileUpload ? importFile : withPhotos ? attachmentJson : standardJson;
    parse(request, response, next);
  });
  app.use(publicSite(resolve(process.cwd(), "dist/client")));
  await app.listen(Number(process.env.PORT ?? 8080), process.env.HOST ?? "0.0.0.0");
  return app;
}

if (require.main === module) void run();
