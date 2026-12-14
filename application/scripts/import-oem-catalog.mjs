import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { isShopVehicleVariant, normalizeShopArticle, shopCategories, shopMakes } = require("../dist/server/shared/parts-shop.js");
const args = process.argv.slice(2);
const apply = args.includes("--apply");
const files = args.filter(value => value !== "--apply");
if (files.length !== 1 || args.length !== (apply ? 2 : 1)) {
  throw new Error("Укажите один файл JSON: node scripts/import-oem-catalog.mjs список.json [--apply].");
}

function clean(value, field, limit) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > limit || value.includes("\0")) {
    throw new Error(`Проверьте поле «${field}».`);
  }
  return value.trim();
}

function source(value) {
  const url = new URL(clean(value, "sourceUrl", 400));
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("Ссылка на источник должна использовать HTTPS и не содержать учётных данных.");
  }
  return url.href;
}

function year(value, field) {
  if (value === undefined || value === null) return null;
  if (!Number.isInteger(value) || value < 1980 || value > new Date().getUTCFullYear() + 1) {
    throw new Error(`Проверьте год «${field}».`);
  }
  return value;
}

function fitRecord(record) {
  if (!shopMakes.includes(record?.make)) throw new Error("Укажите марку Hyundai или Kia в применимости.");
  const fromYear = year(record.fromYear, "fromYear");
  const toYear = year(record.toYear, "toYear");
  if (fromYear !== null && toYear !== null && fromYear > toYear) throw new Error("Проверьте диапазон годов применимости.");
  const variant = record.variant ?? null;
  if (variant !== null && !isShopVehicleVariant(variant)) throw new Error("Укажите известный код модификации.");
  return {
    make: record.make,
    model: clean(record.model, "model", 70),
    fromYear, toYear, variant,
    note: record.note == null ? "" : clean(record.note, "note", 300),
    verificationRequired: true
  };
}

const input = JSON.parse(await readFile(files[0], "utf8"));
const sourceName = clean(input?.sourceName, "sourceName", 120);
const permission = clean(input?.permission, "permission", 230);
if (!Array.isArray(input?.parts) || !input.parts.length || input.parts.length > 100_000) {
  throw new Error("В файле должен быть массив parts с 1–100 000 позициями.");
}

const keys = new Set();
const items = input.parts.map((item, index) => {
  try {
    if (!shopMakes.includes(item?.brand)) throw new Error("Укажите бренд Hyundai или Kia.");
    if (typeof item.category !== "string" || !Object.hasOwn(shopCategories, item.category)) {
      throw new Error("Укажите ключ категории из справочника магазина.");
    }
    const article = clean(item.article, "article", 60).toUpperCase();
    const number = normalizeShopArticle(article);
    if (number.length < 5 || !/\d/.test(number) || /^AC(?:-| |$)/.test(article)) {
      throw new Error("Укажите заводской номер детали.");
    }
    const key = `${item.brand}:${number}`;
    if (keys.has(key)) throw new Error("Номер для этого бренда повторяется в файле.");
    keys.add(key);
    const fits = item.fits ?? [];
    if (!Array.isArray(fits) || fits.length > 50) throw new Error("Для детали допускается до 50 правил применимости.");
    return {
      key, brand: item.brand, article, name: clean(item.name, "name", 140), category: item.category,
      description: `Источник артикула: ${sourceName}, ${source(item.sourceUrl)}. Основание использования: ${permission}.`,
      fits: fits.map(fitRecord)
    };
  } catch (problem) {
    throw new Error(`Строка parts[${index}]: ${problem.message}`);
  }
});

console.log(JSON.stringify({ validated: items.length, source: sourceName, mode: apply ? "apply" : "validation" }));
if (!apply) process.exit(0);
const database = process.env.OEM_CATALOG_DATABASE_URL;
if (!database || !["postgresql:", "postgres:"].includes(new URL(database).protocol)) {
  throw new Error("Задайте PostgreSQL OEM_CATALOG_DATABASE_URL для выбранной базы.");
}

const { Prisma, PrismaClient } = require("@prisma/client");
const db = new PrismaClient({ datasourceUrl: database });
const batchSize = 500;
try {
  const inserted = await db.$transaction(async tx => {
    const brands = await tx.shopBrand.findMany({
      where: { name: { in: [...shopMakes] }, original: true, active: true },
      select: { id: true, name: true }
    });
    const byName = new Map(brands.map(brand => [brand.name, brand.id]));
    const byId = new Map(brands.map(brand => [brand.id, brand.name]));
    if (items.some(item => !byName.has(item.brand))) {
      throw new Error("В базе отсутствует активный оригинальный бренд. Сначала примените миграции приложения.");
    }
    const existing = await tx.shopPart.findMany({
      where: { brandId: { in: brands.map(brand => brand.id) } }, select: { brandId: true, article: true }
    });
    const known = new Set(existing.map(part => `${byId.get(part.brandId)}:${normalizeShopArticle(part.article)}`));
    const pending = items.filter(item => !known.has(item.key));
    for (let offset = 0; offset < pending.length; offset += batchSize) {
      const batch = pending.slice(offset, offset + batchSize);
      const created = await tx.shopPart.createManyAndReturn({
        data: batch.map(({ brand, article, name, category, description }) => ({
          brandId: byName.get(brand), article, name, category, description
        })),
        select: { id: true, article: true, brandId: true }
      });
      const fitByPart = new Map(batch.map(item => [item.key, item.fits]));
      const fits = created.flatMap(part => {
        const key = `${byId.get(part.brandId)}:${normalizeShopArticle(part.article)}`;
        return fitByPart.get(key).map(fit => ({ ...fit, partId: part.id }));
      });
      for (let start = 0; start < fits.length; start += batchSize) {
        await tx.shopFit.createMany({ data: fits.slice(start, start + batchSize) });
      }
    }
    return pending.length;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 120_000 });
  console.log(JSON.stringify({ inserted, alreadyPresent: items.length - inserted }));
} finally {
  await db.$disconnect();
}
