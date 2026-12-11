import { BadRequestException, Controller, ForbiddenException, Get, Header, Query, Req } from "@nestjs/common";
import type { Request } from "express";
import { auditLabels, type AuditAction } from "../shared/admin";
import { currentAccount, db } from "./auth";
import { validDay } from "./slots";

const pageSize = 50;

function queryId(value: unknown) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !/^\d{1,10}$/.test(value) || Number(value) < 1 || Number(value) > 2_147_483_647) {
    throw new BadRequestException("Укажите корректный номер.");
  }
  return Number(value);
}

@Controller("audit")
export class AuditController {
  @Get()
  @Header("Cache-Control", "no-store")
  async list(@Req() request: Request, @Query("action") action: unknown,
    @Query("from") from: unknown, @Query("to") to: unknown, @Query("booking") booking: unknown, @Query("before") before: unknown) {
    if ((await currentAccount(request))?.role !== "ADMIN") throw new ForbiddenException("Журнал действий доступен администратору.");
    if ((from !== undefined && !validDay(from)) || (to !== undefined && !validDay(to)) ||
        (typeof from === "string" && typeof to === "string" && from > to)) {
      throw new BadRequestException("Проверьте даты периода.");
    }
    if (action !== undefined && (typeof action !== "string" || !Object.hasOwn(auditLabels, action))) {
      throw new BadRequestException("Выберите событие из списка.");
    }
    const start = typeof from === "string" ? new Date(`${from}T00:00:00+03:00`) : undefined;
    const end = typeof to === "string" ? new Date(Date.parse(`${to}T00:00:00+03:00`) + 86_400_000) : undefined;
    const cursor = queryId(before);
    const rows = await db.auditEvent.findMany({
      where: { action: action as AuditAction | undefined, bookingId: queryId(booking),
        id: cursor === undefined ? undefined : { lt: cursor }, createdAt: { gte: start, lt: end } },
      select: { id: true, createdAt: true, action: true, actorName: true, actorRole: true, bookingId: true, referenceId: true, details: true },
      orderBy: { id: "desc" }, take: pageSize + 1
    });
    const entries = rows.slice(0, pageSize);
    return { entries, nextBefore: rows.length > pageSize ? entries[pageSize - 1].id : null };
  }
}
