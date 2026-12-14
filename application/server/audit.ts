import { BadRequestException, Controller, ForbiddenException, Get, Header, Query, Req } from "@nestjs/common";
import { Prisma, type AuditEvent } from "@prisma/client";
import type { Request } from "express";
import { auditLabels, instructionAndAuditRoles } from "../shared/admin";
import { currentAccount, db } from "./auth";
import { validDay } from "./slots";

const pageSize = 50;
type AuditRow = Pick<AuditEvent, "id" | "createdAt" | "action" | "actorName" | "actorRole" | "bookingId" | "referenceId" | "details">;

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
    const account = await currentAccount(request);
    if (!account || !instructionAndAuditRoles.includes(account.role)) {
      throw new ForbiddenException("Журнал действий доступен администратору и механику.");
    }
    if ((from !== undefined && !validDay(from)) || (to !== undefined && !validDay(to)) ||
        (typeof from === "string" && typeof to === "string" && from > to)) {
      throw new BadRequestException("Проверьте даты периода.");
    }
    if (action !== undefined && (typeof action !== "string" || !Object.hasOwn(auditLabels, action))) {
      throw new BadRequestException("Выберите событие из списка.");
    }
    const start = typeof from === "string" ? new Date(`${from}T00:00:00+03:00`) : undefined;
    const end = typeof to === "string" ? new Date(Date.parse(`${to}T00:00:00+03:00`) + 86_400_000) : undefined;
    const bookingId = queryId(booking);
    const cursor = queryId(before);
    const mechanic = account.role === "MECHANIC";
    const actorName = mechanic ? Prisma.sql`CASE WHEN e."actorRole" = 'CLIENT' THEN NULL ELSE e."actorName" END` : Prisma.sql`e."actorName"`;
    const details = mechanic ? Prisma.sql`NULL::jsonb` : Prisma.sql`e."details"`;
    const filters = [
      typeof action === "string" ? Prisma.sql`e."action" = ${action}::"AuditAction"` : Prisma.empty,
      bookingId === undefined ? Prisma.empty : Prisma.sql`e."bookingId" = ${bookingId}`,
      cursor === undefined ? Prisma.empty : Prisma.sql`e."id" < ${cursor}`,
      start ? Prisma.sql`e."createdAt" >= (${start.toISOString()}::timestamptz AT TIME ZONE 'UTC')` : Prisma.empty,
      end ? Prisma.sql`e."createdAt" < (${end.toISOString()}::timestamptz AT TIME ZONE 'UTC')` : Prisma.empty
    ];
    if (mechanic) {
      filters.push(Prisma.sql`(
        (e."bookingId" IS NULL AND e."actorId" = ${account.id} AND e."actorRole" = 'MECHANIC')
        OR EXISTS (
          SELECT 1 FROM "Booking" b
          WHERE b."id" = e."bookingId" AND b."mechanicId" = ${account.id} AND b."cancelledAt" IS NULL
        )
      ) AND e."action" NOT IN ('CUSTOMER_IMPORT', 'PAYMENT_RECORDED')
        AND (e."action" <> 'WORK_ORDER_UPDATED' OR e."details" IS NULL)`);
    }
    const where = filters.filter(filter => filter !== Prisma.empty);
    const rows = await db.$queryRaw<AuditRow[]>`
      SELECT e."id", e."createdAt", e."action", ${actorName} AS "actorName", e."actorRole",
        e."bookingId", e."referenceId", ${details} AS "details"
      FROM "AuditEvent" e
      ${where.length ? Prisma.sql`WHERE ${Prisma.join(where, " AND ")}` : Prisma.empty}
      ORDER BY e."id" DESC
      LIMIT ${pageSize + 1}
    `;
    const entries = rows.slice(0, pageSize);
    return { entries, nextBefore: rows.length > pageSize ? entries[pageSize - 1].id : null };
  }
}
