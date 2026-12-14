import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header,
  NotFoundException, Param, ParseIntPipe, Patch, Post, Req, Res
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { Workbook } from "exceljs";
import type { Request, Response } from "express";
import { roleLabels, staffRoles, type StaffRole } from "../shared/services";
import { db, passwordHash, provisionAdminCode } from "./auth";
import { requireCrmSection } from "./crm-access";
import { validDay } from "./slots";

const directorySelect = { id: true, name: true, role: true, roles: true, active: true } as const;
const select = {
  ...directorySelect, email: true, crmCustomRoleId: true,
  passportSeries: true, passportNumber: true, contractNumber: true, contractStart: true, contractEnd: true
} as const;
type StaffRecord = Prisma.AccountGetPayload<{ select: typeof select }>;
const staffWhere = { roles: { hasSome: [...staffRoles] } };
const staffOrder = [{ name: "asc" }, { id: "asc" }] satisfies Prisma.AccountOrderByWithRelationInput[];

function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === "string" && staffRoles.some(role => role === value);
}

function optionalText(value: unknown, maxLength: number, error: string) {
  if (value === undefined || value === null) return value;
  if (typeof value !== "string") throw new BadRequestException(error);
  const result = value.trim();
  if (result.length > maxLength || result.includes("\0")) throw new BadRequestException(error);
  return result || null;
}

function passportDigits(value: unknown, length: number, error: string) {
  const digits = optionalText(value, length, error);
  if (digits && (digits.length !== length || !/^[0-9]+$/.test(digits))) throw new BadRequestException(error);
  return digits;
}

function optionalDate(value: unknown, error: string) {
  const day = optionalText(value, 10, error);
  if (day === undefined || day === null) return day;
  if (!validDay(day) || day.startsWith("0000-")) throw new BadRequestException(error);
  return new Date(`${day}T00:00:00.000Z`);
}

function checkContractDates(start: Date | null | undefined, end: Date | null | undefined) {
  if (start && end && start > end) throw new BadRequestException("Окончание срока договора не может быть раньше его начала.");
}

function staffView(staff: StaffRecord) {
  const { contractStart, contractEnd, ...fields } = staff;
  return { ...fields, contractStart: contractStart?.toISOString().slice(0, 10) ?? null, contractEnd: contractEnd?.toISOString().slice(0, 10) ?? null };
}

function staffInput(body: Record<string, unknown> | undefined) {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const roles = body?.roles;
  const role = body?.role;
  if (!name || name.length > 70 || !Array.isArray(roles) || !roles.length || roles.length > staffRoles.length ||
      !roles.every(isStaffRole) || new Set(roles).size !== roles.length || !isStaffRole(role) || !roles.includes(role)) {
    throw new BadRequestException("Укажите имя, роли сотрудника и роль при входе.");
  }
  const password = body?.password;
  if (password !== undefined && (typeof password !== "string" || password.length < 12 || password.length > 128)) {
    throw new BadRequestException("Пароль сотрудника должен содержать от 12 до 128 символов.");
  }
  const crmCustomRoleId = body?.crmCustomRoleId;
  if (crmCustomRoleId !== undefined && crmCustomRoleId !== null && (typeof crmCustomRoleId !== "number" ||
      !Number.isInteger(crmCustomRoleId) || crmCustomRoleId < 1 || crmCustomRoleId > 2_147_483_647)) {
    throw new BadRequestException("Выберите пользовательскую роль.");
  }
  return {
    name, roles, role, password, crmCustomRoleId,
    passportSeries: passportDigits(body?.passportSeries, 4, "Серия паспорта должна содержать 4 цифры."),
    passportNumber: passportDigits(body?.passportNumber, 6, "Номер паспорта должен содержать 6 цифр."),
    contractNumber: optionalText(body?.contractNumber, 120, "Укажите номер договора длиной до 120 символов."),
    contractStart: optionalDate(body?.contractStart, "Проверьте дату начала срока договора."),
    contractEnd: optionalDate(body?.contractEnd, "Проверьте дату окончания срока договора.")
  };
}

async function checkCustomRole(tx: Prisma.TransactionClient, id: number | null | undefined, roles: StaffRole[]) {
  if (!id) return;
  const custom = await tx.crmCustomRole.findUnique({ where: { id }, select: { base: true } });
  if (!custom || !isStaffRole(custom.base) || !roles.includes(custom.base)) {
    throw new BadRequestException("Для пользовательской роли назначьте соответствующую базовую роль.");
  }
}

async function adminId(request: Request) {
  const account = await requireCrmSection(request, "staff");
  if (account.role !== "ADMIN") throw new ForbiddenException("Управление сотрудниками доступно администратору.");
  return account.id;
}

async function lockStaffManagement(tx: Prisma.TransactionClient, actorId: number) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(21848390)`;
  const admin = await tx.account.findFirst({ where: { id: actorId, active: true, roles: { has: "ADMIN" } }, select: { id: true } });
  if (!admin) throw new ForbiddenException("Права администратора изменились.");
}

async function staffSpreadsheet(staff: StaffRecord[], filename: string, response: Response) {
  const workbook = new Workbook();
  workbook.creator = "АвтоКонтур CRM";
  const sheet = workbook.addWorksheet("Сотрудники", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = [
    { header: "№", width: 9 },
    { header: "Имя", width: 30 },
    { header: "Электронная почта", width: 32 },
    { header: "Роль при входе", width: 24 },
    { header: "Разрешённые роли", width: 38 },
    { header: "Учётная запись", width: 20 },
    { header: "Серия паспорта", width: 18, style: { numFmt: "@" } },
    { header: "Номер паспорта", width: 18, style: { numFmt: "@" } },
    { header: "Номер договора", width: 23, style: { numFmt: "@" } },
    { header: "Начало срока", width: 18, style: { numFmt: "dd.mm.yyyy" } },
    { header: "Окончание срока", width: 20, style: { numFmt: "dd.mm.yyyy" } }
  ];
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF002C5F" } };
  sheet.addRows(staff.map(employee => [
    employee.id, employee.name, employee.email, roleLabels[employee.role],
    employee.roles.map(role => roleLabels[role]).join(", "), employee.active ? "Активна" : "Отключена",
    employee.passportSeries, employee.passportNumber, employee.contractNumber, employee.contractStart, employee.contractEnd
  ]));
  sheet.autoFilter = "A1:K1";
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  response.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  response.send(Buffer.from(await workbook.xlsx.writeBuffer()));
}

@Controller("staff")
export class StaffController {
  @Get()
  @Header("Cache-Control", "no-store")
  async list(@Req() request: Request) {
    const account = await requireCrmSection(request, "staff");
    if (account.role !== "ADMIN") return db.account.findMany({ where: staffWhere, select: directorySelect, orderBy: staffOrder });
    return (await db.account.findMany({ where: staffWhere, select, orderBy: staffOrder })).map(staffView);
  }

  @Get("xlsx")
  async allSpreadsheet(@Req() request: Request, @Res() response: Response) {
    await adminId(request);
    const staff = await db.account.findMany({ where: staffWhere, select, orderBy: staffOrder });
    return staffSpreadsheet(staff, "autocontour-staff.xlsx", response);
  }

  @Get(":id/xlsx")
  async employeeSpreadsheet(@Param("id", ParseIntPipe) id: number, @Req() request: Request, @Res() response: Response) {
    await adminId(request);
    if (id < 1 || id > 2_147_483_647) throw new NotFoundException("Сотрудник не найден.");
    const staff = await db.account.findFirst({ where: { id, ...staffWhere }, select });
    if (!staff) throw new NotFoundException("Сотрудник не найден.");
    return staffSpreadsheet([staff], `autocontour-staff-${id}.xlsx`, response);
  }

  @Post()
  async create(@Body() body: Record<string, unknown>, @Req() request: Request,
    @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    const actorId = await adminId(request);
    const { password, ...input } = staffInput(body);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!password || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException("Укажите электронную почту и пароль сотрудника.");
    }
    checkContractDates(input.contractStart, input.contractEnd);
    const hashed = await passwordHash(password);
    const setup = input.roles.includes("ADMIN") ? provisionAdminCode(email) : undefined;
    try {
      const staff = await db.$transaction(async tx => {
        await lockStaffManagement(tx, actorId);
        await checkCustomRole(tx, input.crmCustomRoleId, input.roles);
        return tx.account.create({ data: { ...input, email, password: hashed, adminTotp: setup?.encrypted }, select });
      });
      return { staff: staffView(staff), totpSetup: setup?.secret ?? null };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("Эта почта уже используется в CRM.");
      }
      throw error;
    }
  }

  @Patch(":id")
  async update(@Param("id", ParseIntPipe) id: number, @Body() body: Record<string, unknown>, @Req() request: Request,
    @Res({ passthrough: true }) response: Response) {
    response.setHeader("Cache-Control", "no-store");
    const actorId = await adminId(request);
    if (id < 1 || id > 2_147_483_647) throw new NotFoundException("Сотрудник не найден.");
    const { password, ...input } = staffInput(body);
    const active = body?.active;
    if (typeof active !== "boolean") throw new BadRequestException("Укажите, активна ли учётная запись.");
    if (id === actorId && (!active || !input.roles.includes("ADMIN"))) {
      throw new ConflictException("Нельзя отключить свою учётную запись или снять с себя роль администратора.");
    }
    const hashed = password ? await passwordHash(password) : undefined;
    return db.$transaction(async tx => {
      await lockStaffManagement(tx, actorId);
      await tx.$queryRaw`SELECT "id" FROM "Account" WHERE "id" = ${id} FOR UPDATE`;
      const previous = await tx.account.findFirst({ where: { id, ...staffWhere } });
      if (!previous) throw new NotFoundException("Сотрудник не найден.");
      await checkCustomRole(tx, input.crmCustomRoleId === undefined ? previous.crmCustomRoleId : input.crmCustomRoleId, input.roles);
      checkContractDates(
        input.contractStart === undefined ? previous.contractStart : input.contractStart,
        input.contractEnd === undefined ? previous.contractEnd : input.contractEnd
      );
      if (previous.roles.includes("MECHANIC") && (!active || !input.roles.includes("MECHANIC"))) {
        const assigned = await tx.booking.count({ where: { mechanicId: id, cancelledAt: null, stage: { not: "CLOSED" } } });
        if (assigned) throw new ConflictException("У механика есть открытые заявки. Завершите их или назначьте другого механика.");
      }
      const grantAdmin = !previous.roles.includes("ADMIN") && input.roles.includes("ADMIN");
      const removeAdmin = previous.roles.includes("ADMIN") && !input.roles.includes("ADMIN");
      const setup = grantAdmin ? provisionAdminCode(previous.email) : undefined;
      const rolesChanged = previous.roles.length !== input.roles.length || previous.roles.some(role => !input.roles.some(item => item === role));
      const staff = await tx.account.update({
        where: { id }, select,
        data: {
          ...input, active,
          ...(hashed ? { password: hashed, failed: 0, lockedUntil: null } : {}),
          ...(setup ? { adminTotp: setup.encrypted, lastOtpStep: null } : {}),
          ...(removeAdmin ? { adminTotp: null, lastOtpStep: null } : {})
        }
      });
      if (rolesChanged || active !== previous.active || hashed) await tx.session.deleteMany({ where: { accountId: id } });
      return { staff: staffView(staff), totpSetup: setup?.secret ?? null };
    });
  }
}
