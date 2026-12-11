import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header,
  Param, Patch, Post, Query, Req
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { Request } from "express";
import { questionLimits, questionStatuses, type CustomerQuestion, type CustomerQuestionPage, type QuestionStatus } from "../shared/questions";
import { currentAccount, db } from "./auth";
import { normalizedPhone } from "./customers";

const pageSize = 25;
const fields = {
  id: true, name: true, phone: true, question: true, status: true, note: true, version: true, createdAt: true
} as const;

function questionView(row: Prisma.CustomerQuestionGetPayload<{ select: typeof fields }>): CustomerQuestion {
  return { ...row, createdAt: row.createdAt.toISOString() };
}

function readText(value: unknown, limit: number) {
  return typeof value === "string" && !value.includes("\0") && value.trim().length <= limit ? value.trim() : null;
}

function readStatus(value: unknown): QuestionStatus {
  if (typeof value !== "string" || !Object.hasOwn(questionStatuses, value)) throw new BadRequestException("Выберите статус вопроса.");
  return value as QuestionStatus;
}

function readId(value: unknown) {
  if (typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value) || Number(value) > 2_147_483_647) {
    throw new BadRequestException("Укажите корректный номер вопроса.");
  }
  return Number(value);
}

async function requireStaff(request: Request) {
  const role = (await currentAccount(request))?.role;
  if (role !== "ADMIN" && role !== "RECEPTIONIST") {
    throw new ForbiddenException("Вопросы клиентов доступны приёмщику и администратору.");
  }
}

@Controller("customer-questions")
export class QuestionsController {
  @Post()
  @Header("Cache-Control", "no-store")
  async submit(@Body() body: Record<string, unknown> | undefined) {
    const name = readText(body?.name, questionLimits.name);
    const phoneText = readText(body?.phone, questionLimits.phone);
    const phone = phoneText ? normalizedPhone(phoneText) : null;
    const question = readText(body?.question, questionLimits.question);
    if (!name || !phone || !question) throw new BadRequestException("Укажите имя, корректный номер телефона и текст вопроса.");

    const requestKey = body?.requestKey;
    if (requestKey !== undefined && (typeof requestKey !== "string" ||
      !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(requestKey))) {
      throw new BadRequestException("Обновите страницу и заполните форму снова.");
    }
    try {
      await db.customerQuestion.create({ data: { name, phone, question, requestKey }, select: { id: true } });
    } catch (problem) {
      if (!requestKey || !(problem instanceof Prisma.PrismaClientKnownRequestError) || problem.code !== "P2002") throw problem;
    }
    return { accepted: true };
  }

  @Get()
  @Header("Cache-Control", "no-store")
  async list(@Req() request: Request, @Query("status") status: unknown, @Query("before") before: unknown): Promise<CustomerQuestionPage> {
    await requireStaff(request);
    const rows = await db.customerQuestion.findMany({
      where: {
        status: status === undefined ? undefined : readStatus(status),
        id: before === undefined ? undefined : { lt: readId(before) }
      },
      select: fields,
      orderBy: { id: "desc" },
      take: pageSize + 1
    });
    const entries = rows.slice(0, pageSize).map(questionView);
    return { entries, nextBefore: rows.length > pageSize ? entries[pageSize - 1].id : null };
  }

  @Patch(":id")
  @Header("Cache-Control", "no-store")
  async update(@Req() request: Request, @Param("id") rawId: string, @Body() body: Record<string, unknown> | undefined) {
    await requireStaff(request);
    const id = readId(rawId);
    const status = readStatus(body?.status);
    const note = readText(body?.note, questionLimits.note);
    const version = body?.version;
    if (note === null || typeof version !== "number" || !Number.isInteger(version) || version < 0 || version >= 2_147_483_647) {
      throw new BadRequestException("Проверьте статус и комментарий.");
    }
    try {
      const updated = await db.customerQuestion.update({
        where: { id, version },
        data: { status, note, version: { increment: 1 } },
        select: fields
      });
      return questionView(updated);
    } catch (problem) {
      if (problem instanceof Prisma.PrismaClientKnownRequestError && problem.code === "P2025") {
        throw new ConflictException("Вопрос изменился. Обновите список перед сохранением.");
      }
      throw problem;
    }
  }
}
