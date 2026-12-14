import { randomUUID } from "node:crypto";
import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, NotFoundException, Param, Patch, Post, Req } from "@nestjs/common";
import { Prisma, type PriceItem } from "@prisma/client";
import type { Request } from "express";
import type { PriceEntry, PublicService } from "../shared/services";
import { db } from "./auth";
import { requireCrmSection } from "./crm-access";

function view({ id, kind, name, slug, description, price, active }: PriceItem): PriceEntry {
  return { id, kind, name, slug, description, price: price.toNumber(), active };
}

export function readPrice(raw: unknown) {
  const value = typeof raw === "number" || typeof raw === "string" ? String(raw).trim() : "";
  if (!/^\d{1,7}(?:[.,]\d{1,2})?$/.test(value)) {
    throw new BadRequestException("Укажите цену в рублях с точностью до копейки.");
  }
  const price = new Prisma.Decimal(value.replace(",", "."));
  if (price.lt("0.01") || price.gt(1_000_000)) {
    throw new BadRequestException("Цена должна быть от 0,01 до 1 000 000 ₽.");
  }
  return price;
}

function priceFields(body: Record<string, unknown> | undefined, kind: PriceEntry["kind"]) {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const description = kind === "WORK" && typeof body?.description === "string" ? body.description.trim() : "";
  if (!name || name.length > 120 || description.length > 500 || typeof body?.active !== "boolean") {
    throw new BadRequestException("Проверьте название, описание и доступность позиции.");
  }
  return { name, description, active: body.active, price: readPrice(body.price) };
}

@Controller()
export class CatalogController {
  @Get("services")
  @Header("Cache-Control", "no-store")
  async services(): Promise<PublicService[]> {
    const items = await db.priceItem.findMany({ where: { kind: "WORK", active: true }, orderBy: { position: "asc" } });
    return items.map(item => ({
      ...view(item), category: item.category, workPrice: item.price.toNumber(), partsPrice: item.publicPartsPrice.toNumber(),
      durationMinutes: item.durationMinutes, demoPrice: item.demoPrice
    }));
  }

  @Get("price-list")
  @Header("Cache-Control", "no-store")
  async list(@Req() request: Request) {
    await requireCrmSection(request, "priceList");
    return (await db.priceItem.findMany({ orderBy: { position: "asc" } })).map(view);
  }

  @Get("journal/price-list")
  @Header("Cache-Control", "no-store")
  async quotePrices(@Req() request: Request) {
    const { role } = await requireCrmSection(request, "journal");
    if (role !== "RECEPTIONIST" && role !== "ADMIN") throw new ForbiddenException();
    return (await db.priceItem.findMany({ where: { active: true }, orderBy: { position: "asc" } })).map(view);
  }

  @Post("price-list")
  async add(@Body() body: Record<string, unknown>, @Req() request: Request) {
    await requireCrmSection(request, "priceList");
    const kind = body?.kind;
    if (kind !== "WORK" && kind !== "PART") throw new BadRequestException("Выберите работу или запчасть.");
    const id = randomUUID();
    return view(await db.priceItem.create({
      data: { id, kind, slug: kind === "WORK" ? `usluga-${id}` : null, ...priceFields(body, kind) }
    }));
  }

  @Patch("price-list/:id")
  async edit(@Param("id") id: string, @Body() body: Record<string, unknown>, @Req() request: Request) {
    await requireCrmSection(request, "priceList");
    const item = await db.priceItem.findUnique({ where: { id }, select: { kind: true } });
    if (!item) throw new NotFoundException("Позиция прайс-листа не найдена.");
    return view(await db.priceItem.update({
      where: { id },
      data: priceFields(body, item.kind)
    }));
  }
}
