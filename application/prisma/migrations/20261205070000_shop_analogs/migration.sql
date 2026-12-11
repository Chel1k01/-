BEGIN;

ALTER TABLE "ShopPart" ADD COLUMN "analogOnly" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "ShopAnalog" (
  "sourceId" INTEGER NOT NULL,
  "analogId" INTEGER NOT NULL,
  CONSTRAINT "ShopAnalog_pkey" PRIMARY KEY ("sourceId", "analogId"),
  CONSTRAINT "ShopAnalog_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "ShopPart" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ShopAnalog_analogId_fkey" FOREIGN KEY ("analogId") REFERENCES "ShopPart" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ShopAnalog_distinct_parts_check" CHECK ("sourceId" <> "analogId")
);
CREATE INDEX "ShopAnalog_analogId_idx" ON "ShopAnalog" ("analogId");

INSERT INTO "ShopAnalog" ("sourceId", "analogId")
SELECT source."id", alternative."id"
FROM "ShopPart" AS source
JOIN "ShopBrand" AS source_brand ON source_brand."id" = source."brandId" AND source_brand."name" = 'Контур Плюс'
JOIN "ShopBrand" AS alternative_brand ON alternative_brand."name" = 'Контур Стандарт'
JOIN "ShopPart" AS alternative ON alternative."brandId" = alternative_brand."id"
  AND alternative."article" = regexp_replace(source."article", '-P$', '-S')
WHERE source."demo" AND alternative."demo" AND source."article" LIKE 'AC-DEMO-%-P';

INSERT INTO "ShopBrand" ("name") VALUES ('Контур Эконом')
ON CONFLICT ("name") DO NOTHING;

WITH standard_sources AS (
  SELECT part."id"
  FROM "ShopPart" AS part
  JOIN "ShopBrand" AS brand ON brand."id" = part."brandId" AND brand."name" = 'Контур Стандарт'
  WHERE part."demo" AND part."article" LIKE 'AC-DEMO-%-S'
  ORDER BY md5(part."article")
  LIMIT 103
), premium_sources AS (
  SELECT part."id"
  FROM "ShopPart" AS part
  JOIN "ShopBrand" AS brand ON brand."id" = part."brandId" AND brand."name" = 'Контур Плюс'
  WHERE part."demo" AND part."article" LIKE 'AC-DEMO-%-P'
  ORDER BY md5(part."article")
  LIMIT 52
), original_sources AS (
  SELECT part."id"
  FROM "ShopPart" AS part
  JOIN "ShopBrand" AS brand ON brand."id" = part."brandId" AND brand."name" = 'Контур Деталь'
  WHERE part."demo" AND part."article" IN ('AC-1014', 'AC-1020', 'AC-1025', 'AC-2016', 'AC-3020', 'AC-3075')
), sources AS (
  SELECT "id" FROM standard_sources
  UNION ALL SELECT "id" FROM premium_sources
  UNION ALL SELECT "id" FROM original_sources
), candidates AS (
  SELECT source.*, concat('AC-ALT-', source."id") AS alternate_article, current_offer."supplierId",
    trunc(current_offer."price" * 0.78, 2) AS alternate_price, current_offer."deliveryDays" AS delivery_days
  FROM sources
  JOIN "ShopPart" AS source ON source."id" = sources."id"
  JOIN LATERAL (
    SELECT offer."supplierId", offer."price", offer."deliveryDays"
    FROM "ShopOffer" AS offer
    JOIN "Supplier" AS supplier ON supplier."id" = offer."supplierId" AND supplier."active"
    WHERE offer."partId" = source."id" AND offer."active"
    ORDER BY offer."price", offer."id"
    LIMIT 1
  ) AS current_offer ON current_offer."price" >= 0.02
  WHERE EXISTS (SELECT 1 FROM "ShopFit" WHERE "partId" = source."id")
), inserted AS (
  INSERT INTO "ShopPart" ("article", "name", "category", "description", "brandId", "photoSet", "demo", "analogOnly")
  SELECT candidate.alternate_article, candidate."name", candidate."category",
    left(concat('Учебный аналог с вымышленным артикулом. Подбор реальной детали уточняют по VIN. ', candidate."description"), 1500),
    brand."id", candidate."photoSet", true, true
  FROM candidates AS candidate
  JOIN "ShopBrand" AS brand ON brand."name" = 'Контур Эконом'
  RETURNING "id", "article"
), related AS (
  SELECT candidate."id" AS source_id, inserted."id" AS analog_id, candidate."supplierId", candidate.alternate_price,
    candidate.delivery_days
  FROM candidates AS candidate
  JOIN inserted ON inserted."article" = candidate.alternate_article
), analog_fits AS (
  INSERT INTO "ShopFit" ("partId", "make", "model", "fromYear", "toYear", "note")
  SELECT related.analog_id, fit."make", fit."model", fit."fromYear", fit."toYear",
    left(concat('Учебная замена. ', fit."note"), 300)
  FROM related
  JOIN "ShopFit" AS fit ON fit."partId" = related.source_id
), analog_offers AS (
  INSERT INTO "ShopOffer" ("partId", "supplierId", "price", "stock", "deliveryDays")
  SELECT analog_id, "supplierId", alternate_price, (source_id % 9) + 2, delivery_days
  FROM related
)
INSERT INTO "ShopAnalog" ("sourceId", "analogId")
SELECT source_id, analog_id FROM related;

COMMIT;
