import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, Param, Put, Req } from "@nestjs/common";
import { Prisma, type Account } from "@prisma/client";
import type { Request } from "express";
import { crmSectionIds, defaultCrmSections, isCrmSection, type CrmRoleAccess, type CrmSectionId } from "../shared/crm-access";
import { staffRoles, type StaffRole } from "../shared/services";
import { crmSectionsFor, currentAccount, db } from "./auth";

type Sections = CrmSectionId | readonly CrmSectionId[];

export async function checkCrmSection(account: Account, section: Sections) {
  const allowed = account.role === "CLIENT" ? [] : await crmSectionsFor(account.role);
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
