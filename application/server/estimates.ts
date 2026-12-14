import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get,
  NotFoundException, Param, ParseIntPipe, Post, Req, Res
} from "@nestjs/common";
import { Prisma, type PriceItem } from "@prisma/client";
import type { Request, Response } from "express";
import { customerDecisionReasonLimit, customerDecisionSources, type CustomerEstimateDecision } from "../shared/admin";
import { currentAccount, db, guestCookie, readToken } from "./auth";
import { checkCrmSection, requireCrmSection } from "./crm-access";
import { readPrice } from "./catalog";
import { recordAudit, type AuditActor } from "./audit-log";

const allowedSubmitStages = ["DIAGNOSIS", "ESTIMATE_REJECTED", "IN_WORK"] as const;
const maxPhotoBytes = 1_000_000;

export async function visibleBooking(id: number, request: Request) {
  const account = await currentAccount(request);
  if (account && account.role !== "CLIENT") await checkCrmSection(account, "journal");
  const booking = await db.booking.findUnique({ where: { id } });
  const guest = readToken(request, guestCookie);
  if (booking && (
    account?.role === "ADMIN" || account?.role === "RECEPTIONIST" ||
    (account?.role === "MECHANIC" && booking.mechanicId === account.id) ||
    (account?.role === "CLIENT" && booking.accountId === account.id) ||
    (!account && guest && !booking.accountId && booking.owner === guest)
  )) return booking;
  throw new NotFoundException("Заявка не найдена.");
}

function parseItems(raw: unknown) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 20) {
    throw new BadRequestException("Добавьте от одной до 20 позиций.");
  }
  return raw.map(item => {
    if (!item || typeof item !== "object" || typeof item.priceItemId !== "string" || !item.priceItemId ||
        item.priceItemId.length > 40 || typeof item.name !== "string" || !item.name || item.name.length > 120 ||
        typeof item.quantity !== "number" || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
      throw new BadRequestException("Выберите позицию из прайс-листа и укажите количество от 1 до 99.");
    }
    return { id: item.priceItemId, name: item.name, quantity: item.quantity, price: readPrice(item.price) };
  });
}

async function estimateItems(tx: Prisma.TransactionClient, input: ReturnType<typeof parseItems>) {
  const ids = [...new Set(input.map(item => item.id))];
  const rows = await tx.$queryRaw<Pick<PriceItem, "id" | "kind" | "name" | "price">[]>`
    SELECT "id", "kind", "name", "price" FROM "PriceItem"
    WHERE "id" IN (${Prisma.join(ids)}) AND "active"
    ORDER BY "id" FOR SHARE
  `;
  const byId = new Map(rows.map(item => [item.id, item]));
  return input.map(line => {
    const item = byId.get(line.id);
    if (!item || item.name !== line.name || !item.price.eq(line.price)) {
      throw new ConflictException("Прайс-лист изменился. Проверьте позиции и цены перед повторной отправкой.");
    }
    return { kind: item.kind, title: item.name, unitPrice: item.price, quantity: line.quantity };
  });
}

export function estimateTotal(items: { unitPrice: Prisma.Decimal; quantity: number }[]) {
  return items.reduce((sum, item) => sum.plus(item.unitPrice.times(item.quantity)), new Prisma.Decimal(0));
}

export const maxOrderAmount = "9999999999.99";

export function parsePhotos(raw: unknown) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > 3) throw new BadRequestException("Можно прикрепить до трёх фото.");
  return raw.map(photo => {
    if (typeof photo !== "string" || photo.length > 1_333_370) throw new BadRequestException("Фото должно быть не больше 1 МБ.");
    const match = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo);
    if (!match) throw new BadRequestException("Допустимы только изображения JPEG и PNG.");
    const content = Buffer.from(match[2], "base64");
    const signature = match[1] === "image/png" ? "89504e470d0a1a0a" : "ffd8ff";
    if (content.length > maxPhotoBytes || !content.toString("hex", 0, 8).startsWith(signature)) {
      throw new BadRequestException("Проверьте формат и размер изображения.");
    }
    return { mime: match[1], content };
  });
}

export async function lockBooking(tx: Prisma.TransactionClient, id: number, where: Prisma.BookingWhereInput = {}) {
  await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${id} FOR UPDATE`;
  return tx.booking.findFirst({ where: { ...where, id } });
}

@Controller("bookings/:id")
export class EstimatesController {
  @Get("details")
  async details(@Param("id", ParseIntPipe) id: number, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    const booking = await visibleBooking(id, request);
    const [photos, estimates] = await Promise.all([
      db.diagnosticPhoto.findMany({ where: { bookingId: id }, select: { id: true }, orderBy: { id: "asc" } }),
      db.estimate.findMany({
        where: { bookingId: id }, orderBy: { id: "desc" },
        select: {
          id: true, additional: true, createdAt: true, resolvedAt: true,
          items: {
            orderBy: { id: "asc" },
            select: { id: true, kind: true, title: true, unitPrice: true, quantity: true, approved: true, decidedAt: true, decidedBy: { select: { name: true } } }
          }
        }
      })
    ]);
    return {
      diagnosis: booking.diagnosis, photos,
      estimates: estimates.map(estimate => ({
        ...estimate, items: estimate.items.map(item => ({ ...item, unitPrice: item.unitPrice.toNumber() }))
      }))
    };
  }

  @Get("photos/:photoId")
  async photo(@Param("id", ParseIntPipe) id: number, @Param("photoId", ParseIntPipe) photoId: number, @Req() request: Request, @Res() response: Response) {
    await visibleBooking(id, request);
    const photo = await db.diagnosticPhoto.findFirst({ where: { id: photoId, bookingId: id } });
    if (!photo) throw new NotFoundException("Фото не найдено.");
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.type(photo.mime).send(Buffer.from(photo.content));
  }

  @Post("estimates")
  async submit(@Param("id", ParseIntPipe) id: number, @Body() body: Record<string, unknown>, @Req() request: Request) {
    const account = await requireCrmSection(request, "journal");
    const input = parseItems(body?.items);
    const photos = parsePhotos(body?.photos);
    const diagnosis = typeof body?.diagnosis === "string" ? body.diagnosis.trim() : "";
    if (diagnosis.length > 3000) throw new BadRequestException("Описание диагностики должно быть не длиннее 3000 символов.");
    return db.$transaction(async tx => {
      const booking = await lockBooking(tx, id);
      if (!booking) throw new NotFoundException("Заявка не найдена.");
      if (account.role === "MECHANIC" && booking.mechanicId !== account.id) throw new NotFoundException("Заявка не найдена.");
      if (booking.cancelledAt || !allowedSubmitStages.some(stage => stage === booking.stage)) {
        throw new ConflictException("Сейчас по этой заявке нельзя отправить смету.");
      }
      if (account.role === "MECHANIC" && booking.stage === "IN_WORK") throw new ForbiddenException("Дополнительные работы согласует приёмщик.");
      if (!booking.diagnosis && !diagnosis) throw new BadRequestException("Укажите результаты диагностики.");
      const items = await estimateItems(tx, input);
      const approved = await tx.estimateItem.findMany({
        where: { estimate: { bookingId: id }, approved: true }, select: { unitPrice: true, quantity: true }
      });
      if (estimateTotal([...approved, ...items]).gt(maxOrderAmount)) {
        throw new BadRequestException("Общая сумма по заявке превышает допустимый предел.");
      }
      const photoCount = await tx.diagnosticPhoto.count({ where: { bookingId: id } });
      if (photoCount + photos.length > 3) throw new BadRequestException("К одной заявке можно прикрепить не больше трёх фото.");
      await tx.booking.update({ where: { id }, data: { diagnosis: diagnosis || booking.diagnosis, stage: "APPROVAL" } });
      if (photos.length) await tx.diagnosticPhoto.createMany({ data: photos.map(photo => ({ ...photo, bookingId: id })) });
      const estimate = await tx.estimate.create({
        data: { bookingId: id, authorId: account.id, additional: booking.stage === "IN_WORK", items: { create: items } },
        select: { id: true }
      });
      await recordAudit(tx, account, "ESTIMATE_SENT", { bookingId: id, referenceId: estimate.id });
      return estimate;
    });
  }

  @Post("estimates/:estimateId/decision")
  async decide(@Param("id", ParseIntPipe) id: number, @Param("estimateId", ParseIntPipe) estimateId: number, @Body() body: Record<string, unknown>, @Req() request: Request) {
    const account = await currentAccount(request);
    if (account?.role !== "CLIENT") throw new ForbiddenException("Для согласования войдите как клиент.");
    return this.resolveEstimate(id, estimateId, body, account);
  }

  @Post("estimates/:estimateId/record-customer-decision")
  async recordCustomerDecision(@Param("id", ParseIntPipe) id: number, @Param("estimateId", ParseIntPipe) estimateId: number,
    @Body() body: Record<string, unknown>, @Req() request: Request) {
    const account = await requireCrmSection(request, "journal");
    if (account.role !== "ADMIN") throw new ForbiddenException("Полученное решение клиента может зафиксировать администратор.");
    const source = body?.source;
    const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
    if (body?.confirmed !== true || typeof source !== "string" || !Object.hasOwn(customerDecisionSources, source) ||
        !reason || reason.includes("\0") || reason.length > customerDecisionReasonLimit) {
      throw new BadRequestException("Укажите канал, пояснение и подтвердите получение решения клиента.");
    }
    return this.resolveEstimate(id, estimateId, body, account, {
      kind: "CUSTOMER_ESTIMATE_DECISION", source: source as CustomerEstimateDecision["source"], reason
    });
  }

  private async resolveEstimate(id: number, estimateId: number, body: Record<string, unknown>,
    account: AuditActor, recordedDecision?: CustomerEstimateDecision) {
    const raw = body?.decisions;
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 20) throw new BadRequestException("Укажите решение по каждой позиции.");
    const decisions = new Map<number, boolean>();
    for (const item of raw) {
      if (!item || !Number.isSafeInteger(item.id) || typeof item.approved !== "boolean" || decisions.has(item.id)) {
        throw new BadRequestException("Проверьте решения по позициям.");
      }
      decisions.set(item.id, item.approved);
    }
    return db.$transaction(async tx => {
      const booking = await lockBooking(tx, id);
      if (!booking || (!recordedDecision && booking.accountId !== account.id)) throw new NotFoundException("Заявка не найдена.");
      const estimate = await tx.estimate.findFirst({ where: { id: estimateId, bookingId: id }, include: { items: true } });
      if (!estimate) throw new NotFoundException("Смета не найдена.");
      if (estimate.resolvedAt || booking.cancelledAt || booking.stage !== "APPROVAL") {
        throw new ConflictException("Согласование этой сметы уже завершено или заявка отменена.");
      }
      if (decisions.size !== estimate.items.length || estimate.items.some(item => !decisions.has(item.id))) {
        throw new BadRequestException("Укажите решение по каждой позиции сметы.");
      }
      const now = new Date();
      const approved = estimate.items.filter(item => decisions.get(item.id));
      for (const item of estimate.items) {
        await tx.estimateItem.update({
          where: { id: item.id }, data: { approved: decisions.get(item.id), decidedAt: now, decidedById: account.id }
        });
      }
      const stage = approved.some(item => item.kind === "PART") ? "WAITING_PARTS"
        : estimate.additional ? "IN_WORK" : approved.length ? "WAITING_REPAIR" : "ESTIMATE_REJECTED";
      await tx.estimate.update({ where: { id: estimateId }, data: { resolvedAt: now } });
      await tx.booking.update({ where: { id }, data: { stage } });
      await recordAudit(tx, account, "ESTIMATE_DECIDED", {
        bookingId: id, referenceId: estimateId, details: recordedDecision
      });
      if (approved.length) {
        await recordAudit(tx, account, estimate.additional ? "WORK_ORDER_UPDATED" : "WORK_ORDER_CREATED", { bookingId: id, referenceId: estimateId });
      }
      return { stage };
    });
  }
}
