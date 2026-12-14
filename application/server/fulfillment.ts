import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get,
  NotFoundException, Param, ParseIntPipe, Patch, Post, Req, Res
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { Request, Response } from "express";
import { paymentCorrectionReasonLimit, type PaymentMethod } from "../shared/services";
import { currentAccount, db } from "./auth";
import { requireCrmSection } from "./crm-access";
import { estimateTotal, lockBooking, maxOrderAmount, visibleBooking } from "./estimates";
import { recordAudit } from "./audit-log";

const itemFields = { id: true, kind: true, title: true, unitPrice: true, quantity: true } as const;

function webAddress(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

function localStoreAddress() {
  const url = webAddress(process.env.PARTS_LOCAL_STORE_URL);
  return url?.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname) &&
    url.pathname === "/" && !url.search && !url.hash ? url : null;
}

async function localStoreConnected(url: URL) {
  try {
    const response = await fetch(new URL("health/", url), {
      redirect: "error", signal: AbortSignal.timeout(1000)
    });
    if (!response.ok) return false;
    const status = await response.json();
    return status.service === "autocontour-parts" && status.crmUrl === `http://127.0.0.1:${process.env.PORT}/`;
  } catch {
    return false;
  }
}

function supplierFields(body: Record<string, unknown> | undefined) {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const contact = typeof body?.contact === "string" ? body.contact.trim() : "";
  const active = body?.active;
  if (!name || name.length > 120 || contact.length > 180 || (active !== undefined && typeof active !== "boolean")) {
    throw new BadRequestException("Проверьте название, контакт и доступность поставщика.");
  }
  return { name, contact: contact || null, active };
}

function supplierConflict(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") throw new ConflictException("Такой поставщик уже есть.");
    if (error.code === "P2025") throw new NotFoundException("Поставщик не найден.");
  }
  throw error;
}

function agreed(id: number): Prisma.EstimateItemWhereInput {
  return { approved: true, estimate: { bookingId: id } };
}

function outstanding(id: number): Prisma.EstimateItemWhereInput {
  return { ...agreed(id), kind: "PART", partOrderId: null };
}

async function requireFulfillmentStaff(request: Request, adminOnly = false) {
  const account = await requireCrmSection(request, "journal");
  if (account.role !== "ADMIN" && (adminOnly || account.role !== "RECEPTIONIST")) throw new ForbiddenException();
  return account;
}

function itemView<T extends { unitPrice: Prisma.Decimal }>(item: T) {
  return { ...item, unitPrice: item.unitPrice.toNumber() };
}

function paymentMethod(value: unknown): PaymentMethod {
  if (value !== "CASH" && value !== "CARD") throw new BadRequestException("Укажите способ оплаты.");
  return value;
}

function paidStage(stage: string) {
  return stage === "PAID" || stage === "CLOSED";
}

async function paymentRevision(tx: Prisma.TransactionClient, bookingId: number) {
  const entry = await tx.auditEvent.findFirst({
    where: { bookingId, action: "WORK_ORDER_UPDATED", details: { path: ["kind"], equals: "PAYMENT_METHOD" } },
    select: { id: true },
    orderBy: { id: "desc" }
  });
  return entry?.id ?? 0;
}

export async function seedDemoSupplier() {
  if (process.env.DEMO_ACCOUNTS !== "true") return;
  await db.supplier.upsert({
    where: { name: "Демо-поставщик" }, update: {}, create: { name: "Демо-поставщик" }
  });
}

@Controller()
export class FulfillmentController {
  @Get("parts-store")
  async partsStore() {
    let store = webAddress(process.env.PARTS_STORE_URL);
    let catalog = webAddress(process.env.PARTS_STORE_CATALOG_URL);
    const local = localStoreAddress();
    const localAttachUrl = local && (!store || store.href === local.href) ? local.href : null;
    if (!store && local && await localStoreConnected(local)) {
      store = local;
      catalog = new URL("catalog/", local);
    }
    return {
      url: store?.href ?? null,
      catalogUrl: store && catalog?.origin === store.origin ? catalog.href : null,
      localAttachUrl
    };
  }

  @Get("suppliers")
  async suppliers(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    const { role } = await requireCrmSection(request, ["journal", "shopSuppliers"]);
    if (role !== "ADMIN" && role !== "RECEPTIONIST") throw new ForbiddenException();
    return db.supplier.findMany({ where: role === "ADMIN" ? {} : { active: true },
      select: { id: true, name: true, contact: true, active: true }, orderBy: { name: "asc" } });
  }

  @Post("suppliers")
  async supplier(@Body() body: Record<string, unknown>, @Req() request: Request) {
    await requireCrmSection(request, "shopSuppliers");
    try {
      return await db.supplier.create({ data: supplierFields(body) });
    } catch (error) { supplierConflict(error); }
  }

  @Patch("suppliers/:id")
  async editSupplier(@Param("id", ParseIntPipe) id: number, @Body() body: Record<string, unknown>, @Req() request: Request) {
    await requireCrmSection(request, "shopSuppliers");
    if (id < 1 || id > 2_147_483_647) throw new NotFoundException("Поставщик не найден.");
    try {
      return await db.supplier.update({ where: { id }, data: supplierFields(body) });
    } catch (error) { supplierConflict(error); }
  }

  @Get("bookings/:id/fulfillment")
  async details(@Param("id", ParseIntPipe) id: number, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    const booking = await visibleBooking(id, request);
    const role = (await currentAccount(request))?.role;
    const canProcure = role === "RECEPTIONIST" || role === "ADMIN";
    const [items, needs, orders, payment] = await Promise.all([
      db.estimateItem.findMany({ where: agreed(id), select: itemFields, orderBy: { id: "asc" } }),
      canProcure ? db.estimateItem.findMany({ where: outstanding(id), select: itemFields, orderBy: { id: "asc" } }) : [],
      canProcure ? db.partOrder.findMany({ where: { bookingId: id }, include: { supplier: { select: { id: true, name: true, contact: true, active: true } },
        items: { select: itemFields } }, orderBy: { id: "asc" } }) : [],
      role === "MECHANIC" ? null : db.payment.findUnique({ where: { bookingId: id } })
    ]);
    const { car, day, time } = booking;
    const revision = role === "ADMIN" && payment && !booking.cancelledAt && paidStage(booking.stage) ? await paymentRevision(db, id) : undefined;
    return {
      car, day, time, items: items.map(itemView), total: estimateTotal(items).toNumber(),
      outstanding: needs.map(itemView), orders: orders.map(order => ({ ...order, items: order.items.map(itemView) })),
      payment: payment ? { ...payment, amount: payment.amount.toNumber() } : null,
      paymentRevision: revision
    };
  }

  @Post("bookings/:id/part-orders")
  async order(@Param("id", ParseIntPipe) id: number, @Body() body: Record<string, unknown>, @Req() request: Request) {
    const account = await requireFulfillmentStaff(request);
    const supplierId = body?.supplierId;
    const itemIds = body?.itemIds;
    if (typeof supplierId !== "number" || !Number.isInteger(supplierId) || supplierId < 1 || supplierId > 2_147_483_647 ||
        !Array.isArray(itemIds) || !itemIds.length || itemIds.length > 100 || !itemIds.every(item => Number.isSafeInteger(item)) ||
        new Set(itemIds).size !== itemIds.length) {
      throw new BadRequestException("Выберите поставщика и запчасти.");
    }
    return db.$transaction(async tx => {
      const booking = await lockBooking(tx, id);
      if (!booking) throw new NotFoundException();
      if (booking.cancelledAt || booking.stage !== "WAITING_PARTS") throw new ConflictException("Заявка сейчас не ожидает запчасти.");
      const suppliers = await tx.$queryRaw<{ id: number }[]>`SELECT "id" FROM "Supplier" WHERE "id" = ${supplierId} AND "active" FOR SHARE`;
      if (!suppliers.length) throw new BadRequestException("Поставщик недоступен для новых заказов.");
      const where = { ...outstanding(id), id: { in: itemIds } };
      if ((await tx.estimateItem.count({ where })) !== itemIds.length) throw new ConflictException("Некоторые позиции уже заказаны или не согласованы.");
      const order = await tx.partOrder.create({ data: { bookingId: id, supplierId }, select: { id: true } });
      await tx.estimateItem.updateMany({ where, data: { partOrderId: order.id } });
      await recordAudit(tx, account, "PART_ORDER_CREATED", { bookingId: id, referenceId: order.id });
      return order;
    });
  }

  @Patch("bookings/:id/part-orders/:orderId")
  async progressOrder(@Param("id", ParseIntPipe) id: number, @Param("orderId", ParseIntPipe) orderId: number,
    @Body() body: Record<string, unknown>, @Req() request: Request) {
    const account = await requireFulfillmentStaff(request);
    const action = body?.action;
    if (action !== "send" && action !== "receive") throw new BadRequestException("Неизвестное действие.");
    return db.$transaction(async tx => {
      const booking = await lockBooking(tx, id);
      if (!booking) throw new NotFoundException();
      if (booking.cancelledAt || booking.stage !== "WAITING_PARTS") throw new ConflictException("Заявка сейчас не ожидает запчасти.");
      const result = await tx.partOrder.updateMany({
        where: { id: orderId, bookingId: id, stage: action === "send" ? "CREATED" : "SENT" },
        data: action === "send" ? { stage: "SENT", sentAt: new Date() } : { stage: "RECEIVED", receivedAt: new Date() }
      });
      if (!result.count) throw new ConflictException("Заказ недоступен для этого действия.");
      await recordAudit(tx, account, action === "send" ? "PART_ORDER_SENT" : "PART_ORDER_RECEIVED", { bookingId: id, referenceId: orderId });
      if (action === "receive") {
        const unreceived = await tx.estimateItem.count({
          where: { ...agreed(id), kind: "PART", OR: [{ partOrderId: null }, { partOrder: { stage: { not: "RECEIVED" } } }] }
        });
        if (!unreceived) {
          await tx.booking.update({ where: { id }, data: { stage: "WAITING_REPAIR" } });
          return { stage: "WAITING_REPAIR" };
        }
      }
      return { stage: "WAITING_PARTS" };
    });
  }

  @Post("bookings/:id/payment")
  async pay(@Param("id", ParseIntPipe) id: number, @Body() body: Record<string, unknown>, @Req() request: Request) {
    const account = await requireFulfillmentStaff(request);
    const method = paymentMethod(body?.method);
    return db.$transaction(async tx => {
      const booking = await lockBooking(tx, id);
      if (!booking) throw new NotFoundException();
      if (booking.cancelledAt || booking.stage !== "READY") throw new ConflictException("Оплату можно отметить после завершения работ.");
      const amount = estimateTotal(await tx.estimateItem.findMany({ where: agreed(id), select: itemFields }));
      if (amount.isZero()) throw new ConflictException("По заявке нет согласованных позиций для оплаты.");
      if (amount.gt(maxOrderAmount)) throw new ConflictException("Сумма оплаты превышает допустимый предел.");
      await tx.payment.create({ data: { bookingId: id, method, amount } });
      await tx.booking.update({ where: { id }, data: { stage: "PAID" } });
      await recordAudit(tx, account, "PAYMENT_RECORDED", { bookingId: id });
      return { stage: "PAID" };
    });
  }

  @Patch("bookings/:id/payment")
  async correctPayment(@Param("id", ParseIntPipe) id: number, @Body() body: Record<string, unknown>, @Req() request: Request) {
    const account = await requireFulfillmentStaff(request, true);
    if (id < 1 || id > 2_147_483_647) throw new NotFoundException("Заказ-наряд не найден.");
    const method = paymentMethod(body?.method);
    const previous = paymentMethod(body?.previousMethod);
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
    const expected = body?.revision;
    if (!reason || reason.includes("\0") || reason.length > paymentCorrectionReasonLimit || typeof expected !== "number" ||
      !Number.isInteger(expected) || expected < 0 || expected > 2_147_483_647) {
      throw new BadRequestException("Укажите причину корректировки и проверьте данные заказ-наряда.");
    }
    if (method === previous) throw new BadRequestException("Выберите новый способ оплаты.");

    return db.$transaction(async tx => {
      const booking = await lockBooking(tx, id);
      if (!booking) throw new NotFoundException("Заказ-наряд не найден.");
      if (booking.cancelledAt || !paidStage(booking.stage)) throw new ConflictException("Корректировка доступна после оплаты.");
      const original = await tx.payment.findUnique({ where: { bookingId: id } });
      if (!original) throw new ConflictException("Оплата по заказ-наряду ещё не зафиксирована.");
      if (original.method !== previous || await paymentRevision(tx, id) !== expected) {
        throw new ConflictException("Реквизиты уже изменились. Обновите заказ-наряд перед сохранением.");
      }
      const updated = await tx.payment.update({ where: { bookingId: id }, data: { method } });
      const audit = await recordAudit(tx, account, "WORK_ORDER_UPDATED", {
        bookingId: id, details: { kind: "PAYMENT_METHOD", previous: original.method, current: updated.method, reason }
      });
      return { payment: { ...updated, amount: updated.amount.toNumber() }, paymentRevision: audit.id };
    });
  }
}
