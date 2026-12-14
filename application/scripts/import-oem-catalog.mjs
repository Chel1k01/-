import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

const require = createRequire(import.meta.url);
const { isShopVehicleVariant, normalizeShopArticle, shopCategories, shopMakes } = require("../dist/server/shared/parts-shop.js");
const maxPhotos = 3;
const { values, positionals: files } = parseArgs({
  allowPositionals: true,
  options: {
    apply: { type: "boolean" },
    "require-photos": { type: "boolean" },
    "expect-target": { type: "string" },
    report: { type: "string" }
  }
});
if (files.length !== 1 || (values["expect-target"] && !values.apply)) {
  throw new Error("Укажите один файл JSON: node scripts/import-oem-catalog.mjs список.json [--require-photos] [--report отчёт.json] [--apply [--expect-target host:port/database]].");
}
if (values.report && resolve(values.report).toLowerCase() === resolve(files[0]).toLowerCase()) {
  throw new Error("Укажите для отчёта отдельный файл.");
}

function clean(value, field, limit) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > limit || value.includes("\0")) {
    throw new Error(`Проверьте поле «${field}».`);
  }
  return value.trim();
}

function source(value, field, limit = 400) {
  let url;
  try { url = new URL(clean(value, field, limit)); }
  catch { throw new Error(`Укажите корректный HTTPS-адрес «${field}».`); }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error(`Адрес «${field}» должен использовать HTTPS и не содержать учётных данных.`);
  }
  return url.href;
}

function photosForPart(raw) {
  if (raw === undefined && !values["require-photos"]) return [];
  if (!Array.isArray(raw) || (values["require-photos"] && raw.length === 0)) {
    throw new Error("Добавьте фото детали с указанием источника и основания публикации.");
  }
  if (raw.length > maxPhotos) throw new Error(`Укажите не больше ${maxPhotos} фотографий для артикула.`);
  const seen = new Set();
  return raw.map((photo, index) => {
    const field = `photos[${index}]`;
    const address = new URL(source(photo?.url, `${field}.url`, 1500));
    address.hash = "";
    if (seen.has(address.href)) throw new Error(`Фото «${field}» повторяется для этого артикула.`);
    seen.add(address.href);
    return {
      url: address.href,
      sourceUrl: source(photo?.sourceUrl, `${field}.sourceUrl`, 1500),
      permission: clean(photo?.permission, `${field}.permission`, 500)
    };
  });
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
const errors = [];
const items = input.parts.flatMap((item, index) => {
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
    const fits = item.fits ?? [];
    if (!Array.isArray(fits) || fits.length > 50) throw new Error("Для детали допускается до 50 правил применимости.");
    const key = `${item.brand}:${number}`;
    if (keys.has(key)) throw new Error("Номер для этого бренда повторяется в файле.");
    const sourceUrl = source(item.sourceUrl, "sourceUrl");
    const result = {
      key, brand: item.brand, article, name: clean(item.name, "name", 140), category: item.category,
      description: `Источник артикула: ${sourceName}, ${sourceUrl}. Основание использования: ${permission}.`,
      sourceUrl, fits: fits.map(fitRecord), photos: photosForPart(item.photos)
    };
    keys.add(key);
    return [result];
  } catch (problem) {
    errors.push({ partIndex: index, message: problem.message });
    return [];
  }
});

const articleNumbers = new Set();
const firstArticleByPhoto = new Map();
const reusedPhotoUrls = new Set();
for (const item of items) {
  const article = normalizeShopArticle(item.article);
  articleNumbers.add(article);
  for (const photo of item.photos) {
    const first = firstArticleByPhoto.get(photo.url);
    if (first === undefined) firstArticleByPhoto.set(photo.url, article);
    else if (first !== article) reusedPhotoUrls.add(photo.url);
  }
}
const stats = {
  mode: values.apply ? "apply" : "validation",
  source: sourceName,
  submitted: input.parts.length,
  validated: items.length,
  uniqueArticleNumbers: articleNumbers.size,
  withPhotos: items.filter(item => item.photos.length).length,
  photos: items.reduce((total, item) => total + item.photos.length, 0),
  reusedPhotoUrls: reusedPhotoUrls.size,
  invalid: errors.length
};
async function report(result = {}) {
  const summary = { ...stats, ...result };
  if (values.report) await writeFile(values.report, JSON.stringify({
    ...summary, permission, errors,
    parts: items.map(({ brand, article, sourceUrl, photos }) => ({ brand, article, sourceUrl, photos }))
  }, null, 2) + "\n");
  console.log(JSON.stringify({ ...summary, errors: errors.slice(0, 20) }));
}
if (errors.length || !values.apply) {
  await report();
  process.exit(errors.length ? 1 : 0);
}

function databaseUrl() {
  const database = process.env.OEM_CATALOG_DATABASE_URL;
  let address;
  try { address = new URL(database); }
  catch { throw new Error("Задайте PostgreSQL OEM_CATALOG_DATABASE_URL для выбранной базы."); }
  if (!["postgresql:", "postgres:"].includes(address.protocol)) {
    throw new Error("Задайте PostgreSQL OEM_CATALOG_DATABASE_URL для выбранной базы.");
  }
  const expected = values["expect-target"];
  const target = `${address.hostname}:${address.port || "5432"}${address.pathname}`;
  if (expected !== undefined && (expected !== target || ["host", "hostaddr", "port", "dbname", "service"].some(key => address.searchParams.has(key)))) {
    throw new Error("Выбранная база не совпадает с --expect-target или адрес переопределён параметрами подключения.");
  }
  return database;
}

const { Prisma, PrismaClient } = require("@prisma/client");
const db = new PrismaClient({ datasourceUrl: databaseUrl() });
const batchSize = 500;
try {
  const result = await db.$transaction(async tx => {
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
      where: { brandId: { in: brands.map(brand => brand.id) } }, select: { id: true, brandId: true, article: true, demo: true }
    });
    const known = new Map();
    for (const part of existing) {
      const key = `${byId.get(part.brandId)}:${normalizeShopArticle(part.article)}`;
      const candidates = known.get(key);
      if (candidates) candidates.push(part);
      else known.set(key, [part]);
    }
    const pending = items.filter(item => !known.has(item.key));
    for (let offset = 0; offset < pending.length; offset += batchSize) {
      const batch = pending.slice(offset, offset + batchSize);
      const created = await tx.shopPart.createManyAndReturn({
        data: batch.map(({ brand, article, name, category, description }) => ({
          brandId: byName.get(brand), article, name, category, description
        })),
        select: { id: true, article: true, brandId: true, demo: true }
      });
      const fitByPart = new Map(batch.map(item => [item.key, item.fits]));
      const fits = created.flatMap(part => {
        const key = `${byId.get(part.brandId)}:${normalizeShopArticle(part.article)}`;
        known.set(key, [part]);
        return fitByPart.get(key).map(fit => ({ ...fit, partId: part.id }));
      });
      for (let start = 0; start < fits.length; start += batchSize) {
        await tx.shopFit.createMany({ data: fits.slice(start, start + batchSize) });
      }
    }
    const skippedPhotoParts = [];
    const galleryItems = items.flatMap(item => {
      if (!item.photos.length) return [];
      const matches = known.get(item.key);
      if (matches.length !== 1 || matches[0].demo) {
        skippedPhotoParts.push({ brand: item.brand, article: item.article, reason: matches.length !== 1 ? "ambiguous" : "demo" });
        return [];
      }
      return [{ id: matches[0].id, photos: item.photos }];
    });
    let insertedPhotos = 0;
    let skippedGalleryPhotos = 0;
    for (let offset = 0; offset < galleryItems.length; offset += batchSize) {
      const batch = galleryItems.slice(offset, offset + batchSize);
      const previous = await tx.shopPartPhoto.findMany({
        where: { partId: { in: batch.map(item => item.id) } },
        select: { partId: true, url: true, position: true }
      });
      const byPart = new Map();
      for (const photo of previous) {
        const gallery = byPart.get(photo.partId) ?? { urls: new Set(), last: 0 };
        gallery.urls.add(photo.url);
        gallery.last = Math.max(gallery.last, photo.position);
        byPart.set(photo.partId, gallery);
      }
      const photos = batch.flatMap(item => {
        const gallery = byPart.get(item.id);
        const fresh = item.photos.filter(photo => !gallery?.urls.has(photo.url));
        const available = Math.max(0, maxPhotos - (gallery?.urls.size ?? 0));
        skippedGalleryPhotos += Math.max(0, fresh.length - available);
        return fresh.slice(0, available).map((photo, index) => ({
          ...photo, partId: item.id, position: (gallery?.last ?? 0) + index + 1
        }));
      });
      for (let start = 0; start < photos.length; start += batchSize) {
        insertedPhotos += (await tx.shopPartPhoto.createMany({ data: photos.slice(start, start + batchSize) })).count;
      }
    }
    return {
      inserted: pending.length, alreadyPresent: items.length - pending.length,
      insertedPhotos, skippedGalleryPhotos, skippedPhotoParts, offersCreated: 0
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 120_000 });
  await report(result);
} finally {
  await db.$disconnect();
}
