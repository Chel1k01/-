import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, Param, ParseIntPipe, Post, Put, Req } from "@nestjs/common";
import { Prisma, type Account } from "@prisma/client";
import type { Request } from "express";
import { crmSectionIds, defaultCrmSections, isCrmSection, type CrmCustomRole, type CrmRoleAccess, type CrmSectionId } from "../shared/crm-access";
import { roleLabels, staffRoles, type StaffRole } from "../shared/services";
import { accountCrmSections, currentAccount, db } from "./auth";

type Sections = CrmSectionId | readonly CrmSectionId[];

export async function checkCrmSection(account: Account, section: Sections) {
  const allowed = await accountCrmSections(account);
  if (!(typeof section === "string" ? allowed.includes(section) : section.some(id => allowed.includes(id)))) {
    throw new ForbiddenException("Доступ к разделу отключён для вашей роли.");
  }
}

export async function requireCrmSection(request: Request, section: Sections) {
  const account = await currentAccount(request);
  if (!account) throw new ForbiddenException("Войдите под учётной записью сотрудника.");
  await checkCrmSection(account, section);
  return account;
}

async function requireAccessAdmin(request: Request) {
  if ((await currentAccount(request))?.role !== "ADMIN") {
    throw new ForbiddenException("Права ролей настраивает администратор.");
  }
}

function sectionsInput(value: unknown) {
  if (!Array.isArray(value) || value.length > crmSectionIds.length || !value.every(isCrmSection) ||
      new Set(value).size !== value.length) throw new BadRequestException("Проверьте список разделов.");
  return crmSectionIds.filter(section => value.includes(section));
}

function customRoleView(row: { id: number; name: string; base: Account["role"]; sections: string[]; version: number }): CrmCustomRole {
  if (row.base === "ADMIN" || row.base === "CLIENT") throw new Error("Invalid base CRM role");
  return { ...row, base: row.base, sections: row.sections.filter(isCrmSection) };
}

@Controller("crm-role-access")
export class CrmAccessController {
  @Get()
  @Header("Cache-Control", "no-store")
  async list(@Req() request: Request): Promise<CrmRoleAccess[]> {
    await requireAccessAdmin(request);
    const saved = await db.crmRoleAccess.findMany();
    return staffRoles.map(role => {
      const row = saved.find(record => record.role === role);
      return { role, sections: row ? row.sections.filter(isCrmSection) : defaultCrmSections(role), version: row?.version ?? 0 };
    });
  }

  @Get("custom")
  @Header("Cache-Control", "no-store")
  async custom(@Req() request: Request) {
    await requireAccessAdmin(request);
    return (await db.crmCustomRole.findMany({ orderBy: { name: "asc" } })).map(customRoleView);
  }

  @Post("custom")
  @Header("Cache-Control", "no-store")
  async createCustom(@Body() body: Record<string, unknown> | undefined, @Req() request: Request) {
    await requireAccessAdmin(request);
    const name = typeof body?.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
    const base = body?.base;
    if (name.length < 2 || name.length > 60 || /[\x00-\x1f]/.test(name) ||
        Object.values(roleLabels).some(label => label.toLocaleLowerCase("ru") === name.toLocaleLowerCase("ru")) ||
        (base !== "MECHANIC" && base !== "RECEPTIONIST")) throw new BadRequestException("Укажите новое название и базовую роль.");
    const sections = sectionsInput(body?.sections);
    try {
      return customRoleView(await db.crmCustomRole.create({ data: { name, base, sections } }));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("Роль с таким названием уже существует.");
      }
      throw error;
    }
  }

  @Put("custom/:id")
  @Header("Cache-Control", "no-store")
  async updateCustom(@Param("id", ParseIntPipe) id: number, @Body() body: Record<string, unknown> | undefined, @Req() request: Request) {
    await requireAccessAdmin(request);
    const sections = sectionsInput(body?.sections);
    const version = body?.version;
    if (id < 1 || id > 2_147_483_647 || typeof version !== "number" || !Number.isInteger(version) ||
        version < 1 || version >= 2_147_483_647) throw new BadRequestException("Проверьте роль и версию настроек.");
    try {
      return customRoleView(await db.crmCustomRole.update({ where: { id, version }, data: { sections, version: { increment: 1 } } }));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        throw new ConflictException("Права уже изменены. Обновите список перед сохранением.");
      }
      throw error;
    }
  }

  @Put(":role")
  @Header("Cache-Control", "no-store")
  async update(@Param("role") rawRole: string, @Body() body: Record<string, unknown> | undefined, @Req() request: Request): Promise<CrmRoleAccess> {
    await requireAccessAdmin(request);
    const role: StaffRole | undefined = staffRoles.find(item => item === rawRole);
    const requested = body?.sections;
    const version = body?.version;
    if (!role || !Array.isArray(requested) || requested.length > crmSectionIds.length ||
        !requested.every(isCrmSection) || new Set(requested).size !== requested.length ||
        typeof version !== "number" || !Number.isInteger(version) || version < 0 || version >= 2_147_483_647) {
      throw new BadRequestException("Проверьте роль, список разделов и версию настроек.");
    }
    const sections = crmSectionIds.filter(section => requested.includes(section));
    try {
      if (version === 0) {
        await db.crmRoleAccess.create({ data: { role, sections } });
      } else {
        await db.crmRoleAccess.update({ where: { role, version }, data: { sections, version: { increment: 1 } } });
      }
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2025"].includes(error.code)) {
        throw new ConflictException("Права уже изменены. Обновите список перед сохранением.");
      }
      throw error;
    }
    return { role, sections, version: version + 1 };
  }
}
