BEGIN;

ALTER TABLE "Supplier"
  ADD COLUMN "contractNumber" VARCHAR(120),
  ADD COLUMN "contractStart" DATE,
  ADD COLUMN "contractEnd" DATE,
  ADD COLUMN "address" VARCHAR(300),
  ADD COLUMN "director" VARCHAR(150),
  ADD COLUMN "taxId" VARCHAR(12),
  ADD CONSTRAINT "Supplier_contract_dates_check" CHECK (
    "contractStart" IS NULL OR "contractEnd" IS NULL OR "contractEnd" >= "contractStart"
  ),
  ADD CONSTRAINT "Supplier_tax_id_check" CHECK ("taxId" IS NULL OR "taxId" ~ '^[0-9]{10}([0-9]{2})?$');

ALTER TABLE "ShopBrand" ADD COLUMN "original" BOOLEAN NOT NULL DEFAULT false;
INSERT INTO "ShopBrand" ("name", "original") VALUES ('Hyundai', true), ('Kia', true)
ON CONFLICT ("name") DO UPDATE SET "original" = true, "active" = true;

UPDATE "ShopPart" AS part SET "brandId" = factory."id"
FROM "ShopBrand" AS previous, "ShopBrand" AS factory
WHERE part."brandId" = previous."id" AND previous."name" = 'Контур Плюс'
  AND part."demo" AND NOT part."analogOnly" AND part."article" LIKE 'AC-DEMO-%-P'
  AND factory."name" = CASE
    WHEN part."article" LIKE 'AC-DEMO-Hy-%' THEN 'Hyundai'
    WHEN part."article" LIKE 'AC-DEMO-Ki-%' THEN 'Kia'
  END
  AND NOT EXISTS (SELECT 1 FROM "ShopPart" AS retained WHERE retained."brandId" = factory."id" AND retained."article" = part."article");

ALTER TABLE "ShopPart" ADD COLUMN "estimatePriceId" TEXT;
CREATE UNIQUE INDEX "ShopPart_estimatePriceId_key" ON "ShopPart" ("estimatePriceId");
ALTER TABLE "ShopPart" ADD CONSTRAINT "ShopPart_estimatePriceId_fkey"
  FOREIGN KEY ("estimatePriceId") REFERENCES "PriceItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE "ShopPart" AS part
SET "estimatePriceId" = price."id"
FROM (VALUES ('AC-1014', 'oil-filter'), ('AC-1020', 'air-filter'), ('AC-2016', 'spark-plug')) AS matches(article, price_id)
JOIN "PriceItem" AS price ON price."id" = matches.price_id AND price."kind" = 'PART'
WHERE part."article" = matches.article
  AND part."brandId" = (SELECT brand."id" FROM "ShopBrand" AS brand WHERE brand."name" = 'Контур Деталь');

INSERT INTO "ShopBrand" ("name", "active")
SELECT 'Без бренда', false
WHERE EXISTS (
  SELECT 1 FROM "PriceItem" AS price WHERE price."kind" = 'PART'
    AND NOT EXISTS (SELECT 1 FROM "ShopPart" AS linked WHERE linked."estimatePriceId" = price."id")
)
ON CONFLICT ("name") DO NOTHING;

INSERT INTO "ShopPart" ("article", "name", "category", "description", "active", "brandId", "estimatePriceId")
SELECT 'SMETA-' || upper(md5(price."id")), price."name", 'other', '', false, brand."id", price."id"
FROM "PriceItem" AS price
JOIN "ShopBrand" AS brand ON brand."name" = 'Без бренда'
WHERE price."kind" = 'PART'
  AND NOT EXISTS (SELECT 1 FROM "ShopPart" AS linked WHERE linked."estimatePriceId" = price."id");

COMMIT;
