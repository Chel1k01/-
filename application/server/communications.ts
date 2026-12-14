import {
  BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Logger, NotFoundException,
  Param, ParseIntPipe, Patch, Post, Query, Req, Res, UnauthorizedException, type OnModuleDestroy, type OnModuleInit
} from "@nestjs/common";
import { Prisma, type NotificationKind, type Role } from "@prisma/client";
import type { Request, Response } from "express";
import { accountCrmSections, currentAccount, db } from "./auth";
import { checkCrmSection } from "./crm-access";
import { parsePhotos } from "./estimates";

const chatPageSize = 40;
const hour = 60 * 60 * 1000;
const inboxKinds: Record<Role, NotificationKind[]> = {
  CLIENT: ["CHAT", "STATUS", "RESCHEDULED", "REMINDER_DAY", "REMINDER_HOURS"],
  RECEPTIONIST: ["CHAT"],
  MECHANIC: ["ASSIGNMENT", "UNASSIGNED", "RESCHEDULED", "CHAT"],
  ADMIN: []
};
const moscowDay = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Europe/Moscow" });
const chatSelect = {
  id: true, text: true, createdAt: true, senderId: true, senderRole: true,
  sender: { select: { name: true } }, photos: { select: { id: true }, orderBy: { id: "asc" } }
} satisfies Prisma.ChatMessageSelect;

type MessageRecord = Prisma.ChatMessageGetPayload<{ select: typeof chatSelect }>;

function messageView(message: MessageRecord, accountId: number) {
  const { id, text, createdAt, sender, senderRole, senderId, photos } = message;
  return { id, text, createdAt, senderName: sender.name, senderRole, sentByMe: senderId === accountId, photos };
}

async function signedIn(request: Request) {
  const account = await currentAccount(request);
  if (!account) throw new UnauthorizedException("Войдите в учётную запись.");
  return account;
}

async function chatAccess(bookingId: number, request: Request) {
  const account = await signedIn(request);
  if (account.role === "ADMIN") {
    throw new ForbiddenException("Чат доступен клиенту, приёмщику и назначенному механику.");
  }
  if (account.role !== "CLIENT") await checkCrmSection(account, "journal");
  const booking = await db.booking.findFirst({
    where: {
      id: bookingId,
      ...(account.role === "CLIENT" ? { accountId: account.id } : {}),
      ...(account.role === "MECHANIC" ? { mechanicId: account.id, cancelledAt: null } : {})
    },
    select: { id: true, accountId: true, mechanicId: true }
  });
  if (!booking || !booking.accountId) throw new NotFoundException("Чат по заявке пока недоступен.");
  return { booking, account };
}

async function syncReminders(recipientId?: number) {
  const now = new Date();
  const kinds = [["REMINDER_DAY", 24], ["REMINDER_HOURS", 2]] as const;
  const today = moscowDay.format(now);
  const tomorrow = moscowDay.format(new Date(now.getTime() + 24 * hour));
  await db.$transaction(async tx => {
    // A reschedule waits for the reminder write, then retires reminders for the old slot.
    const bookings = await tx.$queryRaw<{ id: number; accountId: number; day: string; time: string; scheduleVersion: number }[]>`
      SELECT "id", "accountId", "day", "time", "scheduleVersion" FROM "Booking"
      WHERE "accountId" IS NOT NULL AND "cancelledAt" IS NULL AND "day" IN (${today}, ${tomorrow})
        AND "stage" IN ('NEW', 'CONFIRMED', 'ASSIGNED')
        ${recipientId === undefined ? Prisma.empty : Prisma.sql`AND "accountId" = ${recipientId}`}
      ORDER BY "id" FOR SHARE`;
    const reminders: Prisma.NotificationCreateManyInput[] = [];
    for (const booking of bookings) {
      const remaining = Date.parse(`${booking.day}T${booking.time}:00+03:00`) - now.getTime();
      for (const [kind, hours] of kinds) {
        if (remaining > 0 && remaining <= hours * hour) {
          reminders.push({
            recipientId: booking.accountId, bookingId: booking.id, kind, createdAt: now,
            visitDay: booking.day, visitTime: booking.time, dedupeKey: `${kind}:${booking.id}:${booking.scheduleVersion}`
          });
        }
      }
    }
    if (reminders.length) await tx.notification.createMany({ data: reminders, skipDuplicates: true });
  });
}

@Injectable()
export class ReminderScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReminderScheduler.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  onModuleInit() {
    void this.run();
    this.timer = setInterval(() => void this.run(), 60_000);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private async run() {
    if (this.running) return;
    this.running = true;
    try {
      await syncReminders();
    } catch (error) {
      this.logger.warn(error instanceof Error ? error.message : "Could not generate appointment reminders");
    } finally {
      this.running = false;
    }
  }
}

function positiveId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 2_147_483_647;
}

@Controller()
export class CommunicationsController {
  @Get("bookings/:id/chat")
  async chat(@Param("id", ParseIntPipe) id: number, @Query("before") before: string | undefined,
    @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    const { account } = await chatAccess(id, request);
    const earlier = before === undefined ? undefined : Number(before);
    if (earlier !== undefined && !positiveId(earlier)) throw new BadRequestException("Некорректный номер сообщения.");
    const messages = await db.chatMessage.findMany({
      where: { bookingId: id, id: earlier === undefined ? undefined : { lt: earlier } },
      orderBy: { id: "desc" }, take: chatPageSize + 1, select: chatSelect
    });
    return {
      messages: messages.slice(0, chatPageSize).reverse().map(message => messageView(message, account.id)),
      hasOlder: messages.length > chatPageSize
    };
  }

  @Post("bookings/:id/chat")
  async send(@Param("id", ParseIntPipe) id: number, @Body() body: Record<string, unknown>, @Req() request: Request) {
    const { account, booking } = await chatAccess(id, request);
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    const photos = parsePhotos(body?.photos);
    if (text.length > 2000 || (!text && !photos.length)) throw new BadRequestException("Введите сообщение до 2000 символов или прикрепите фото.");
    return db.$transaction(async tx => {
      const createdAt = new Date();
      const message = await tx.chatMessage.create({
        data: { bookingId: id, senderId: account.id, senderRole: account.role, text, createdAt, photos: { create: photos } },
        select: chatSelect
      });
      const recipients = account.role === "CLIENT"
        ? await tx.account.findMany({
          where: { active: true, OR: [{ roles: { has: "RECEPTIONIST" } }, ...(booking.mechanicId
            ? [{ id: booking.mechanicId, roles: { has: "MECHANIC" as const } }] : [])] }, select: { id: true }
        })
        : [{ id: booking.accountId! }];
      if (recipients.length) {
        await tx.notification.createMany({
          data: recipients.map(recipient => ({ recipientId: recipient.id, bookingId: id, kind: "CHAT", messageId: message.id, createdAt }))
        });
      }
      return messageView(message, account.id);
    });
  }

  @Patch("bookings/:id/chat/read")
  async readChat(@Param("id", ParseIntPipe) id: number, @Body() body: Record<string, unknown>, @Req() request: Request) {
    const { account } = await chatAccess(id, request);
    if (!positiveId(body?.through)) throw new BadRequestException("Некорректный номер сообщения.");
    await db.notification.updateMany({
      where: { recipientId: account.id, bookingId: id, kind: "CHAT", readAt: null, messageId: { lte: body.through } },
      data: { readAt: new Date() }
    });
    return { read: true };
  }

  @Get("bookings/:id/chat/photos/:photoId")
  async photo(@Param("id", ParseIntPipe) id: number, @Param("photoId", ParseIntPipe) photoId: number,
    @Req() request: Request, @Res() response: Response) {
    await chatAccess(id, request);
    const photo = await db.chatPhoto.findFirst({ where: { id: photoId, message: { bookingId: id } } });
    if (!photo) throw new NotFoundException("Фото не найдено.");
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.type(photo.mime).send(Buffer.from(photo.content));
  }

  @Get("notifications")
  async notifications(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Query("refresh") refresh: string | undefined) {
    response.setHeader("Cache-Control", "no-store");
    const account = await signedIn(request);
    if (account.role !== "CLIENT" && !(await accountCrmSections(account)).includes("journal")) return { entries: [], unread: 0 };
    if (account.role === "CLIENT" && refresh !== "live") await syncReminders(account.id);
    const kinds = inboxKinds[account.role];
    if (!kinds.length) return { entries: [], unread: 0 };
    const where = { recipientId: account.id, kind: { in: kinds } };
    const [entries, unread] = await db.$transaction([
      db.notification.findMany({
        where, orderBy: { id: "desc" }, take: 40,
        select: { id: true, bookingId: true, kind: true, stage: true, visitDay: true, visitTime: true, createdAt: true, readAt: true }
      }),
      db.notification.count({ where: { ...where, readAt: null } })
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { entries, unread };
  }

  @Patch("notifications/read")
  async read(@Body() body: Record<string, unknown>, @Req() request: Request) {
    const account = await signedIn(request);
    if (account.role !== "CLIENT") await checkCrmSection(account, "journal");
    const id = body?.id;
    const through = body?.through;
    if (!positiveId(id) && !positiveId(through)) throw new BadRequestException("Укажите уведомление.");
    const match = positiveId(id) ? { id } : { id: { lte: through as number } };
    await db.notification.updateMany({
      where: { ...match, recipientId: account.id, kind: { in: inboxKinds[account.role] }, readAt: null }, data: { readAt: new Date() }
    });
    return { read: true };
  }
}
