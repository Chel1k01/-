import { randomUUID } from "node:crypto";
import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, NotFoundException, Param, Patch, Post, Put, Req } from "@nestjs/common";
import { Prisma, type WorkSchedule } from "@prisma/client";
import type { Request } from "express";
import { hourLabel, weekdays, type ServicePostCalendar, type ServicePostSettings, type WorkWeek } from "../shared/services";
import { db } from "./auth";
import { requireCrmSection } from "./crm-access";

const dayMs = 86_400_000;
const moscowDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow", dateStyle: "short" });

export function todayInMoscow(now = Date.now()) {
  return moscowDate.format(now);
}

export function dateKeys(from: string, count: number) {
  const first = Date.parse(`${from}T00:00:00Z`);
  return Array.from({ length: count }, (_, index) => new Date(first + index * dayMs).toISOString().split("T")[0])
    .filter(day => day.length === 10);
}

function hoursFromWeek(day: string, week: WorkWeek | undefined) {
  const index = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  const window = week?.[index];
  return window ? Array.from({ length: window.end - window.start }, (_, offset) => hourLabel(window.start + offset)) : [];
}

export function hoursForDay(day: string, schedules: WorkSchedule[]) {
  return hoursFromWeek(day, schedules.find(schedule => schedule.effectiveFrom <= day)?.week as WorkWeek | undefined);
}

export function postScheduleAt(lastDay: string) {
  return {
    availability: { where: { effectiveFrom: { lte: lastDay } }, orderBy: { effectiveFrom: "desc" } },
    operatingWeeks: { where: { effectiveFrom: { lte: lastDay } }, orderBy: { effectiveFrom: "desc" } }
  } as const satisfies Prisma.ServicePostInclude;
}

type PostTimetable = Prisma.ServicePostGetPayload<{ include: ReturnType<typeof postScheduleAt> }>;

export function postHoursForDay(post: PostTimetable, day: string, commonHours: string[]) {
  if (!post.availability.find(change => change.effectiveFrom <= day)?.active) return [];
  const week = post.operatingWeeks.find(change => change.effectiveFrom <= day)?.week as WorkWeek | null | undefined;
  if (!week) return commonHours;
  const configured = hoursFromWeek(day, week);
  return commonHours.filter(hour => configured.includes(hour));
}

export async function servicePostsForDay(day: string, database: Prisma.TransactionClient = db): Promise<ServicePostCalendar[]> {
  const [posts, schedules] = await Promise.all([
    database.servicePost.findMany({
      include: { ...postScheduleAt(day), mechanicLinks: { select: { mechanicId: true } } },
      orderBy: { name: "asc" }
    }),
    schedulesThrough(day, database)
  ]);
  const commonHours = hoursForDay(day, schedules);
  return posts.map(post => ({
    id: post.id, name: post.name, profile: post.profile, active: post.availability[0]?.active ?? false,
    hours: postHoursForDay(post, day, commonHours), mechanicIds: post.mechanicLinks.map(link => link.mechanicId)
  }));
}

export function schedulesThrough(day: string, database: Prisma.TransactionClient = db) {
  return database.workSchedule.findMany({ where: { effectiveFrom: { lte: day } }, orderBy: { effectiveFrom: "desc" } });
}

export async function lockSchedule(tx: Prisma.TransactionClient, change = false) {
  // Changes and visit reservations read the same timetable until their transactions finish.
  const lock = change ? Prisma.sql`pg_advisory_xact_lock(90426, 1)` : Prisma.sql`pg_advisory_xact_lock_shared(90426, 1)`;
  await tx.$executeRaw`SELECT ${lock}`;
}

function postFields(body: Record<string, unknown> | undefined) {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 80 || typeof body?.active !== "boolean") {
    throw new BadRequestException("Укажите название поста и его доступность.");
  }
  const profile = typeof body.profile === "string" ? body.profile.trim() : undefined;
  if ((body.profile !== undefined && profile === undefined) || (profile && (profile.length > 140 || profile.includes("\0")))) {
    throw new BadRequestException("Укажите профиль поста длиной до 140 символов.");
  }
  return { name, active: body.active, profile };
}

function postConflict(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") throw new ConflictException("Пост с таким названием уже есть.");
    if (error.code === "P2025") throw new NotFoundException("Пост не найден.");
  }
  throw error;
}

function weekInput(raw: unknown): WorkWeek {
  if (!Array.isArray(raw) || raw.length !== weekdays.length) {
    throw new BadRequestException("Укажите график для каждого дня недели.");
  }
  return raw.map((day, index) => {
    if (day === null) return null;
    const start = day?.start;
    const end = day?.end;
    if (typeof start !== "number" || typeof end !== "number" || !Number.isInteger(start) || !Number.isInteger(end) ||
        start < 0 || end > 24 || start >= end) {
      throw new BadRequestException(`${weekdays[index]}. Укажите целые часы и время закрытия позже открытия.`);
    }
    return { start, end };
  });
}

function postMechanics(raw: unknown): number[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.length > 100 || new Set(raw).size !== raw.length ||
      !raw.every(id => typeof id === "number" && Number.isInteger(id) && id >= 1 && id <= 2_147_483_647)) {
    throw new BadRequestException("Проверьте список механиков поста.");
  }
  return raw as number[];
}

const postSettings = (day: string) => ({
  operatingWeeks: { where: { effectiveFrom: { lte: day } }, orderBy: { effectiveFrom: "desc" }, take: 1 },
  mechanicLinks: { include: { mechanic: { select: { id: true, name: true, active: true, roles: true } } }, orderBy: { mechanic: { name: "asc" } } }
} as const satisfies Prisma.ServicePostInclude);

function postView(post: Prisma.ServicePostGetPayload<{ include: ReturnType<typeof postSettings> }>): ServicePostSettings {
  return {
    id: post.id, name: post.name, active: post.active, profile: post.profile,
    mechanics: post.mechanicLinks.map(({ mechanic }) =>
      ({ id: mechanic.id, name: mechanic.name, available: mechanic.active && mechanic.roles.includes("MECHANIC") })),
    week: (post.operatingWeeks[0]?.week as WorkWeek | null | undefined) ?? null
  };
}

async function savePostSettings(tx: Prisma.TransactionClient, id: string, day: string, week: WorkWeek | null | undefined, ids: number[] | undefined) {
  if (week !== undefined) {
    const value = week ?? Prisma.DbNull;
    await tx.postOperatingWeek.upsert({
      where: { postId_effectiveFrom: { postId: id, effectiveFrom: day } },
      create: { postId: id, effectiveFrom: day, week: value }, update: { week: value }
    });
  }
  if (ids !== undefined) {
    if (ids.length) {
      await tx.$queryRaw`SELECT "id" FROM "Account" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR SHARE`;
      const eligible = await tx.account.count({ where: { id: { in: ids }, roles: { has: "MECHANIC" }, active: true } });
      if (eligible !== ids.length) throw new BadRequestException("Один из выбранных механиков недоступен.");
    }
    await tx.servicePostMechanic.deleteMany({ where: { postId: id } });
    if (ids.length) await tx.servicePostMechanic.createMany({ data: ids.map(mechanicId => ({ postId: id, mechanicId })) });
  }
}

export async function checkPostAssignment(
  tx: Prisma.TransactionClient, postId: string, mechanicId: number,
  visit: { id: number; day: string; time: string }
) {
  const post = (await servicePostsForDay(visit.day, tx)).find(item => item.id === postId);
  if (!post?.active || !post.hours.includes(visit.time)) {
    throw new ConflictException("По графику пост не работает в час визита.");
  }
  if (post.mechanicIds.length && !post.mechanicIds.includes(mechanicId)) {
    throw new ConflictException("Выбранный механик не закреплён за этим постом.");
  }
  const overlap = await tx.booking.findFirst({
    where: { id: { not: visit.id }, day: visit.day, time: visit.time, cancelledAt: null, stage: { not: "CLOSED" },
      OR: [{ post: postId }, { mechanicId }] },
    select: { post: true }
  });
  if (overlap) throw new ConflictException(overlap.post === postId ? "На пост уже назначена заявка в это время." : "Механик уже занят в это время.");
}

@Controller()
export class OperatingController {
  @Get("posts")
  @Header("Cache-Control", "no-store")
  async posts(@Req() request: Request) {
    await requireCrmSection(request, "posts");
    const records = await db.servicePost.findMany({ include: postSettings(todayInMoscow()), orderBy: { name: "asc" } });
    return records.map(postView);
  }

  @Get("journal/posts")
  @Header("Cache-Control", "no-store")
  async journalPosts(@Req() request: Request) {
    const account = await requireCrmSection(request, "journal");
    if (account.role !== "ADMIN") throw new ForbiddenException();
    return db.servicePost.findMany({ where: { active: true }, select: { id: true, name: true, active: true }, orderBy: { name: "asc" } });
  }

  @Post("posts")
  async addPost(@Body() body: Record<string, unknown>, @Req() request: Request) {
    await requireCrmSection(request, "posts");
    const fields = postFields(body);
    const week = body?.week === undefined || body.week === null ? body?.week : weekInput(body.week);
    const mechanicIds = postMechanics(body?.mechanicIds);
    try {
      return await db.$transaction(async tx => {
        await lockSchedule(tx, true);
        const day = todayInMoscow();
        const post = await tx.servicePost.create({
          data: { id: randomUUID(), ...fields, availability: { create: { effectiveFrom: day, active: fields.active } } }
        });
        await savePostSettings(tx, post.id, day, week, mechanicIds);
        return postView(await tx.servicePost.findUniqueOrThrow({ where: { id: post.id }, include: postSettings(day) }));
      });
    } catch (error) { postConflict(error); }
  }

  @Patch("posts/:id")
  async editPost(@Param("id") id: string, @Body() body: Record<string, unknown>, @Req() request: Request) {
    await requireCrmSection(request, "posts");
    const fields = postFields(body);
    const week = body?.week === undefined || body.week === null ? body?.week : weekInput(body.week);
    const mechanicIds = postMechanics(body?.mechanicIds);
    try {
      return await db.$transaction(async tx => {
        await lockSchedule(tx, true);
        const post = await tx.servicePost.update({ where: { id }, data: fields });
        const effectiveFrom = todayInMoscow();
        await tx.postAvailability.upsert({
          where: { postId_effectiveFrom: { postId: id, effectiveFrom } },
          create: { postId: id, effectiveFrom, active: post.active },
          update: { active: post.active }
        });
        await savePostSettings(tx, id, effectiveFrom, week, mechanicIds);
        return postView(await tx.servicePost.findUniqueOrThrow({ where: { id }, include: postSettings(effectiveFrom) }));
      });
    } catch (error) { postConflict(error); }
  }

  @Get("work-schedule")
  @Header("Cache-Control", "no-store")
  async schedule() {
    const [schedule] = await schedulesThrough(todayInMoscow());
    return { week: schedule.week };
  }

  @Put("work-schedule")
  async saveSchedule(@Body() body: Record<string, unknown>, @Req() request: Request) {
    await requireCrmSection(request, "schedule");
    const week = weekInput(body?.week);
    await db.$transaction(async tx => {
      await lockSchedule(tx, true);
      const effectiveFrom = todayInMoscow();
      await tx.workSchedule.upsert({ where: { effectiveFrom }, create: { effectiveFrom, week }, update: { week } });
    });
    return { week };
  }
}
