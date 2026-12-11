import { BadRequestException, ConflictException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { DaySlots, VisitSlot } from "../shared/services";
import { db } from "./auth";
import { dateKeys, hoursForDay, schedulesThrough, todayInMoscow } from "./operating";

export function validDay(day: unknown): day is string {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

export function future(day: string, time: string, now = Date.now()) {
  return Date.parse(`${day}T${time}:00+03:00`) > now;
}

export function validTime(time: unknown): time is string {
  return typeof time === "string" && /^(?:[01]\d|2[0-3]):00$/.test(time);
}

export async function availableTimes(day: unknown): Promise<DaySlots> {
  if (!validDay(day)) throw new BadRequestException("Укажите корректную дату.");
  const [schedule, taken, post] = await Promise.all([
    schedulesThrough(day),
    db.booking.findMany({ where: { day, reserved: { not: null } }, select: { time: true } }),
    db.servicePost.findFirst({ where: { active: true }, select: { id: true } })
  ]);
  const hours = hoursForDay(day, schedule);
  return { hours, times: post ? hours.filter(time => future(day, time) && !taken.some(slot => slot.time === time)) : [] };
}

export async function canReserveTime(tx: Prisma.TransactionClient, day: string, time: string) {
  if (!future(day, time) || !hoursForDay(day, await schedulesThrough(day, tx)).includes(time)) return false;
  const posts = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "ServicePost" WHERE "active" ORDER BY "id" LIMIT 1 FOR SHARE
  `;
  return posts.length > 0;
}

export async function nearestTime(day: unknown, time: unknown): Promise<VisitSlot | null> {
  if (!validDay(day) || (time !== undefined && !validTime(time))) {
    throw new BadRequestException("Укажите корректную дату и время.");
  }
  const now = Date.now();
  const today = todayInMoscow(now);
  const start = day < today ? today : day;
  const days = dateKeys(start, 30);
  const [schedule, booked, post] = await Promise.all([
    schedulesThrough(days.at(-1) ?? start),
    db.booking.findMany({ where: { day: { in: days }, reserved: { not: null } }, select: { reserved: true } }),
    db.servicePost.findFirst({ where: { active: true }, select: { id: true } })
  ]);
  if (!post) return null;
  const taken = new Set(booked.map(booking => booking.reserved));
  for (const date of days) {
    const found = hoursForDay(date, schedule).find(slot =>
      !(date === day && typeof time === "string" && slot < time) && future(date, slot, now) && !taken.has(`${date} ${slot}`)
    );
    if (found) return { day: date, time: found };
  }
  return null;
}

export async function slotConflict(day: string, time: string, message: string) {
  return new ConflictException({ statusCode: 409, message, nearest: await nearestTime(day, time) });
}
