import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { isShopVehicleVariant, normalizeShopArticle, shopCategories, shopMakes, type ShopMake, type ShopVehicle } from "../shared/parts-shop";
import { db } from "./auth";

type CatalogQuery = {
  q?: string; category?: string; brand?: string; sort?: string; promo?: string; page?: string;
  fit?: string; vehicles?: string; view?: string;
};

function folded(column: Prisma.Sql) {
  // PostgreSQL databases with the C locale only fold ASCII via lower().
  return Prisma.sql`translate(lower(${column}), 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ', 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя')`;
}

function vehicles(raw: string | undefined) {
  if (!raw) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new BadRequestException("Проверьте параметры подбора."); }
  if (!Array.isArray(parsed) || parsed.length > 200) throw new BadRequestException("Проверьте параметры подбора.");
  return parsed.map((item: Partial<ShopVehicle> | null) => {
    if (!item || !shopMakes.includes(item.make as ShopMake) || typeof item.model !== "string" ||
      !item.model.trim() || item.model.length > 70 || (item.variant != null && !isShopVehicleVariant(item.variant)) || (item.year !== null &&
        (!Number.isInteger(item.year) || Number(item.year) < 1980 || Number(item.year) > new Date().getUTCFullYear() + 1))) {
      throw new BadRequestException("Проверьте параметры подбора.");
    }
    return { make: item.make, model: item.model.trim().toLocaleLowerCase("ru-RU"), year: item.year, variant: item.variant ?? null };
  });
}

export async function catalogPage(query: CatalogQuery, pageSize: number, publicOnly: boolean) {
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 100).toLocaleLowerCase("ru-RU") : "";
  const article = normalizeShopArticle(search);
  const normalizedArticle = Prisma.sql`regexp_replace(lower(part."article"), '[^a-z0-9]', '', 'g')`;
  const exactArticle = article.length >= 3 ? Prisma.sql`${normalizedArticle} = ${article}` : Prisma.sql`false`;
  const category = typeof query.category === "string" && Object.hasOwn(shopCategories, query.category) ? query.category : "";
  const brand = typeof query.brand === "string" && /^\d{1,10}$/.test(query.brand) ? Number(query.brand) : 0;
  const requested = Math.max(1, Math.min(2_147_483_647, Math.floor(Number(query.page) || 1)));
  const promo = publicOnly && query.promo === "yes";
  const priceSort = publicOnly && query.sort === "price";
  const deliverySort = publicOnly && query.sort === "delivery";
  const byAssortment = publicOnly && !query.sort && !search;
  const byArticle = publicOnly && search && !query.sort;
  const compareOffers = promo || priceSort || deliverySort;
  const strictFit = query.fit === "my" || query.fit === "vin";
  const cars = publicOnly && (strictFit || query.fit === "yes") ? vehicles(query.vehicles) : [];
  const matchingCars = cars.length ? Prisma.sql`
    EXISTS (
      SELECT 1 FROM "ShopFit" AS fit
      JOIN jsonb_to_recordset(${JSON.stringify(cars)}::jsonb) AS car(make text, model text, year int, variant text)
        ON fit."make" = car.make AND ${folded(Prisma.sql`fit."model"`)} = car.model
        AND ${query.fit === "vin" ? Prisma.sql`fit."variant" IS NOT DISTINCT FROM car.variant`
          : Prisma.sql`(fit."variant" IS NULL OR fit."variant" = car.variant OR car.variant IS NULL)`}
        AND (car.year IS NULL OR ((fit."fromYear" IS NULL OR fit."fromYear" <= car.year)
          AND (fit."toYear" IS NULL OR fit."toYear" >= car.year)))
      WHERE fit."partId" = part."id"
    )
  ` : Prisma.sql`false`;
  const fitFilter = strictFit && publicOnly
    ? Prisma.sql`AND ${matchingCars}`
    : cars.length ? Prisma.sql`AND (${matchingCars} OR NOT EXISTS (
      SELECT 1 FROM "ShopFit" AS fit WHERE fit."partId" = part."id"
    ))` : Prisma.empty;
  const metric = priceSort ? Prisma.sql`offers.price` : deliverySort ? Prisma.sql`offers.delivery` : Prisma.sql`NULL::integer`;
  const rank = byAssortment
    ? Prisma.sql`row_number() OVER (PARTITION BY coalesce(part."photoSet", part."category") ORDER BY part."name", part."id")`
    : byArticle && article ? Prisma.sql`CASE WHEN ${exactArticle} THEN 0 ELSE 1 END` : Prisma.sql`0`;
  const searchColumn = publicOnly
    ? Prisma.sql`part."article" || ' ' || part."name" || ' ' || brand."name"`
    : Prisma.sql`part."name" || ' ' || part."article" || ' ' || brand."name"`;

  const [result] = await db.$queryRaw<{ ids: number[]; page: number; total: number }[]>`
    WITH matches AS MATERIALIZED (
      SELECT part."id", part."name", ${rank} AS rank, ${metric} AS metric
      FROM "ShopPart" AS part
      JOIN "ShopBrand" AS brand ON brand."id" = part."brandId"
      ${compareOffers ? Prisma.sql`LEFT JOIN LATERAL (
        SELECT min(offer."price") AS price, min(offer."deliveryDays") AS delivery
        FROM "ShopOffer" AS offer JOIN "Supplier" AS supplier ON supplier."id" = offer."supplierId"
        WHERE offer."partId" = part."id" AND offer."stock" > 0 AND offer."active" AND supplier."active"
        ${promo ? Prisma.sql`AND offer."compareAtPrice" > offer."price"` : Prisma.empty}
      ) AS offers ON true` : Prisma.empty}
      WHERE true
        ${publicOnly ? Prisma.sql`AND part."active" AND (NOT part."analogOnly" OR ${exactArticle}) AND brand."active"` : Prisma.empty}
        ${publicOnly && process.env.SHOP_DEMO_CATALOG !== "true" ? Prisma.sql`AND NOT part."demo"` : Prisma.empty}
        ${category ? Prisma.sql`AND part."category" = ${category}` : Prisma.empty}
        ${brand > 0 && brand <= 2_147_483_647 ? Prisma.sql`AND part."brandId" = ${brand}` : Prisma.empty}
        ${search ? Prisma.sql`AND (strpos(${folded(searchColumn)}, ${search}) > 0
          ${article.length >= 3 ? Prisma.sql`OR strpos(${normalizedArticle}, ${article}) > 0` : Prisma.empty})` : Prisma.empty}
        ${promo ? Prisma.sql`AND offers.price IS NOT NULL` : Prisma.empty}
        ${fitFilter}
    ), pagination AS (
      SELECT count(*)::int AS total, least(${requested}::int, greatest(1, ceil(count(*)::numeric / ${pageSize})::int)) AS page
      FROM matches
    )
    SELECT pagination.*, ARRAY(
      SELECT "id" FROM matches ORDER BY metric NULLS LAST, rank, "name", "id"
      OFFSET (SELECT (page - 1) * ${pageSize} FROM pagination) LIMIT ${pageSize}
    ) AS ids FROM pagination
  `;
  return result;
}

export async function catalogModels(): Promise<Record<ShopMake, string[]>> {
  const models: Record<ShopMake, string[]> = { Hyundai: [], Kia: [] };
  const rows = await db.$queryRaw<{ make: string; model: string }[]>`
    SELECT DISTINCT fit."make", fit."model"
    FROM "ShopFit" AS fit JOIN "ShopPart" AS part ON part."id" = fit."partId"
    JOIN "ShopBrand" AS brand ON brand."id" = part."brandId"
    WHERE part."active" AND NOT part."analogOnly" AND brand."active"
    ${process.env.SHOP_DEMO_CATALOG !== "true" ? Prisma.sql`AND NOT part."demo"` : Prisma.empty}
    ORDER BY fit."model"
  `;
  for (const { make, model } of rows) {
    if (make === "Hyundai" || make === "Kia") models[make].push(model);
  }
  return models;
}
