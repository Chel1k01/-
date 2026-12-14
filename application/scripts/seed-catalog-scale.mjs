import { PrismaClient } from "@prisma/client";

const target = 10_000;
const database = process.env.CATALOG_FIXTURE_DATABASE_URL;
const url = database && new URL(database);
if (!url || url.protocol !== "postgresql:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    !/^\/autocontour_(catalog|test)_[a-z0-9_]+$/.test(url.pathname)) {
  throw new Error("Укажите отдельную локальную БД autocontour_catalog_* или autocontour_test_* в CATALOG_FIXTURE_DATABASE_URL.");
}

const db = new PrismaClient({ datasourceUrl: database });
const shown = { active: true, analogOnly: false, brand: { active: true } };

try {
  const result = await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(812202612)::text`;
    const before = await tx.shopPart.count({ where: shown });
    const missing = Math.max(0, target - before);
    if (!missing) return { before, after: before, added: 0, addedAlternatives: 0 };

    await tx.$executeRaw`
      CREATE TEMP TABLE catalog_scale_seed ON COMMIT DROP AS
      WITH template AS (
        SELECT part."id", part."name", part."category", part."photoSet", part."brandId",
          min(offer."price") AS price, row_number() OVER (ORDER BY part."id") AS slot,
          count(*) OVER () AS template_count
        FROM "ShopPart" AS part
        JOIN "ShopBrand" AS brand ON brand."id" = part."brandId" AND brand."active"
        JOIN "ShopOffer" AS offer ON offer."partId" = part."id" AND offer."active"
        WHERE part."active" AND part."demo" AND NOT part."analogOnly"
          AND part."article" LIKE 'AC-DEMO-%'
        GROUP BY part."id"
      ), previous AS (
        SELECT coalesce(max(substring("article", 10)::integer), 0) AS last_number
        FROM "ShopPart" WHERE "article" ~ '^AC-SCALE-[0-9]{6}$'
      )
      SELECT template.*, sequence.number,
        'AC-SCALE-' || lpad(sequence.number::text, 6, '0') AS article,
        template.price + 100 + (sequence.number % 29) * 17 AS current_price
      FROM previous
      CROSS JOIN LATERAL generate_series(previous.last_number + 1, previous.last_number + ${missing}::int) AS sequence(number)
      JOIN template ON template.slot = ((sequence.number - 1) % template.template_count) + 1
    `;
    const added = await tx.$executeRaw`
      INSERT INTO "ShopPart" ("article", "name", "category", "description", "photoSet", "brandId", "demo")
      SELECT article, "name" || ' · вариант ' || lpad(number::text, 6, '0'), "category",
        'Учебная позиция. Артикул, применимость, цены и остатки вымышлены.',
        "photoSet", "brandId", true
      FROM catalog_scale_seed
    `;
    if (added !== missing) throw new Error("В тестовой базе отсутствуют исходные позиции миграций.");

    const addedAlternatives = await tx.$executeRaw`
      INSERT INTO "ShopPart" ("article", "name", "category", "description", "photoSet", "brandId", "demo", "analogOnly")
      SELECT seed.article || '-A' || alternate.number,
        seed."name" || ' · учебный аналог ' || alternate.number, seed."category",
        'Учебная позиция для проверки сравнения предложений. Для ремонта применимость нужно подтвердить.',
        seed."photoSet", brand."id", true, true
      FROM catalog_scale_seed AS seed
      CROSS JOIN LATERAL generate_series(1, CASE WHEN seed.number % 2 = 0 THEN 2 ELSE 1 END) AS alternate(number)
      JOIN "ShopBrand" AS brand ON brand."name" = CASE alternate.number WHEN 1 THEN 'Контур Деталь' ELSE 'Контур Стандарт' END
      WHERE seed.number % 10 < 7 AND brand."active"
    `;

    await tx.$executeRaw`
      CREATE TEMP TABLE catalog_scale_added ON COMMIT DROP AS
      SELECT part."id" AS part_id, seed."id" AS template_id, seed.number, variant.code,
        round(seed.current_price * CASE variant.code WHEN 0 THEN 1.00 WHEN 1 THEN 0.78 ELSE 0.67 END, 2) AS price
      FROM catalog_scale_seed AS seed CROSS JOIN (VALUES (0, ''), (1, '-A1'), (2, '-A2')) AS variant(code, suffix)
      JOIN "ShopPart" AS part ON part."article" = seed.article || variant.suffix AND part."demo"
    `;

    await tx.$executeRaw`
      INSERT INTO "ShopFit" ("partId", "make", "model", "fromYear", "toYear", "note")
      SELECT added.part_id, fit."make", fit."model", fit."fromYear", fit."toYear",
        'Учебная применимость из каталога, параметры реальной детали уточняют по VIN.'
      FROM catalog_scale_added AS added JOIN "ShopFit" AS fit ON fit."partId" = added.template_id
    `;
    const offers = await tx.$executeRaw`
      INSERT INTO "ShopOffer" ("partId", "supplierId", "price", "compareAtPrice", "stock", "deliveryDays")
      SELECT added.part_id, supplier."id", added.price + (supplier.rank - 1) * 50,
        CASE WHEN added.number % 5 = 0 AND supplier.rank = 1 THEN round(added.price * 1.2, 2) END,
        (added.number % 23) + 1, (added.number + supplier.rank - 1) % 6
      FROM catalog_scale_added AS added
      CROSS JOIN (
        SELECT "id", row_number() OVER (ORDER BY "id")::int AS rank
        FROM "Supplier" WHERE "active" AND "name" IN ('Склад Север', 'Склад Центр')
        ORDER BY "id" LIMIT 2
      ) AS supplier
    `;
    if (offers < added + addedAlternatives) throw new Error("В тестовой базе нет активных складов учебного каталога.");

    await tx.$executeRaw`
      INSERT INTO "ShopAnalog" ("sourceId", "analogId")
      SELECT source.part_id, analog.part_id
      FROM catalog_scale_added AS source JOIN catalog_scale_added AS analog ON analog.number = source.number
      WHERE source.code = 0 AND analog.code > 0
    `;
    const after = await tx.shopPart.count({ where: shown });
    if (after !== target) throw new Error("Не удалось довести количество опубликованных деталей до 10 000.");
    return { before, after, added, addedAlternatives, offers };
  }, { maxWait: 10_000, timeout: 120_000 });
  console.log(JSON.stringify(result));
} finally {
  await db.$disconnect();
}
