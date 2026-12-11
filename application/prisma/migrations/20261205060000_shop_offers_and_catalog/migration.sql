BEGIN;

ALTER TABLE "ShopPart" ADD COLUMN "photoSet" TEXT;
ALTER TABLE "ShopOffer" ADD COLUMN "compareAtPrice" DECIMAL(12,2);
ALTER TABLE "ShopOffer" ADD CONSTRAINT "ShopOffer_compare_at_price_check"
  CHECK ("compareAtPrice" IS NULL OR "compareAtPrice" > "price");

UPDATE "ShopPart" AS part
SET "photoSet" = photo.key
FROM (VALUES
  ('AC-1014', 'oil-filter'), ('AC-1020', 'air-filter'), ('AC-1025', 'cabin-filter'),
  ('AC-2016', 'spark-plug'), ('AC-3020', 'brake-pads'), ('AC-3075', 'brake-disc')
) AS photo(article, key)
WHERE part."article" = photo.article AND part."brandId" = (
  SELECT "id" FROM "ShopBrand" WHERE "name" = 'Контур Деталь'
);

INSERT INTO "ShopBrand" ("name") VALUES ('Контур Стандарт'), ('Контур Плюс')
ON CONFLICT ("name") DO NOTHING;

WITH profiles(code, name, category, description, photo_key, base_price, profile_number) AS (
  VALUES
    ('OF', 'Масляный фильтр', 'filters', 'Сменный фильтр системы смазки. Тип корпуса, размеры и резьбу сверяют по каталогу производителя.', 'oil-filter', 590, 1),
    ('AF', 'Воздушный фильтр', 'filters', 'Панельный элемент впуска. Перед заказом сверяют размеры и форму корпуса воздушного фильтра.', 'air-filter', 815, 2),
    ('CF', 'Фильтр салона', 'filters', 'Сменный фильтр системы вентиляции. Размеры зависят от корпуса и комплектации автомобиля.', 'cabin-filter', 730, 3),
    ('SP', 'Свеча зажигания', 'ignition', 'Свеча для бензинового двигателя. Для подбора нужны код двигателя, параметры резьбы и калильное число.', 'spark-plug', 775, 4),
    ('BP', 'Комплект тормозных колодок', 'brakes', 'Комплект колодок для одной оси. Перед заказом проверяют тип суппорта, размеры накладок и датчик износа.', 'brake-pads', 2690, 5),
    ('BD', 'Тормозной диск', 'brakes', 'Диск для дискового тормозного механизма. При подборе сверяют диаметр, толщину и параметры ступицы.', 'brake-disc', 3020, 6),
    ('SL', 'Стойка стабилизатора', 'suspension', 'Тяга стабилизатора поперечной устойчивости. При подборе уточняют ось, сторону и длину тяги.', 'suspension', 1180, 7),
    ('WS', 'Датчик скорости колеса', 'electrical', 'Датчик для системы ABS. Сверяют ось, сторону, длину провода и разъём.', 'sensor', 1620, 8),
    ('WB', 'Щётка стеклоочистителя', 'other', 'Щётка ветрового стекла. Для подбора нужны сторона установки, длина и крепление.', 'wiper', 790, 9)
), generations(make, model, code, from_year, to_year, generation_number) AS (
  VALUES
    ('Hyundai', 'Solaris', 'RB', 2011, 2017, 1), ('Hyundai', 'Solaris', 'HCR', 2017, 2022, 2),
    ('Hyundai', 'Creta', 'GS', 2016, 2021, 3), ('Hyundai', 'Creta', 'SU2', 2021, 2025, 4),
    ('Hyundai', 'Tucson', 'TL', 2015, 2020, 5), ('Hyundai', 'Tucson', 'NX4', 2021, 2025, 6),
    ('Hyundai', 'Santa Fe', 'DM', 2012, 2018, 7), ('Hyundai', 'Santa Fe', 'TM', 2018, 2023, 8),
    ('Hyundai', 'Elantra', 'AD', 2015, 2020, 9), ('Hyundai', 'Elantra', 'CN7', 2020, 2025, 10),
    ('Hyundai', 'Sonata', 'LF', 2014, 2019, 11), ('Hyundai', 'Sonata', 'DN8', 2019, 2025, 12),
    ('Hyundai', 'i30', 'GD', 2012, 2017, 13), ('Hyundai', 'i30', 'PD', 2017, 2024, 14),
    ('Hyundai', 'Staria', 'US4', 2021, 2025, 15),
    ('Kia', 'Rio', 'QB', 2011, 2017, 16), ('Kia', 'Rio', 'FB', 2017, 2022, 17),
    ('Kia', 'Sportage', 'QL', 2015, 2021, 18), ('Kia', 'Sportage', 'NQ5', 2021, 2025, 19),
    ('Kia', 'Sorento', 'UM', 2014, 2020, 20), ('Kia', 'Sorento', 'MQ4', 2020, 2025, 21),
    ('Kia', 'Ceed', 'JD', 2012, 2018, 22), ('Kia', 'Ceed', 'CD', 2018, 2025, 23),
    ('Kia', 'Cerato', 'YD', 2013, 2018, 24), ('Kia', 'Cerato', 'BD', 2018, 2024, 25),
    ('Kia', 'Soul', 'PS', 2014, 2019, 26), ('Kia', 'Soul', 'SK3', 2019, 2025, 27),
    ('Kia', 'Seltos', 'SP2', 2020, 2025, 28), ('Kia', 'K5', 'DL3', 2020, 2025, 29)
), variants(brand_name, code, surcharge) AS (
  VALUES ('Контур Стандарт', 'S', 0), ('Контур Плюс', 'P', 180)
), seed AS (
  SELECT
    concat('AC-DEMO-', substring(generations.make, 1, 2), '-', generations.code, '-', profiles.code, '-', variants.code) AS article,
    concat(profiles.name, ' · ', generations.make, ' ', generations.model, ' ', generations.code) AS name,
    profiles.category, profiles.description, profiles.photo_key, generations.make, generations.model,
    generations.code AS generation, generations.from_year, generations.to_year, brand."id" AS brand_id,
    profiles.base_price + variants.surcharge + (generations.generation_number % 9) * 43 AS price,
    (generations.generation_number * 5) + profiles.profile_number + (variants.surcharge / 180) AS seed_number
  FROM profiles CROSS JOIN generations CROSS JOIN variants
  JOIN "ShopBrand" AS brand ON brand."name" = variants.brand_name
), inserted AS (
  INSERT INTO "ShopPart" ("article", "name", "category", "description", "brandId", "photoSet", "demo")
  SELECT article, name, category,
    concat(description, ' Учебная позиция с вымышленным артикулом, пригодность детали проверяют отдельно.'),
    brand_id, photo_key, true
  FROM seed
  ON CONFLICT ("brandId", "article") DO NOTHING
  RETURNING "id", "article", "brandId"
), seed_fits AS (
  INSERT INTO "ShopFit" ("partId", "make", "model", "fromYear", "toYear", "note")
  SELECT inserted."id", seed.make, seed.model, seed.from_year, seed.to_year,
    concat('Учебная привязка к поколению ', seed.generation, '. Для подбора реальной запчасти уточните VIN и номер детали.')
  FROM inserted
  JOIN seed ON seed.article = inserted."article" AND seed.brand_id = inserted."brandId"
)
INSERT INTO "ShopOffer" ("partId", "supplierId", "price", "compareAtPrice", "stock", "deliveryDays")
SELECT inserted."id", supplier."id", offer.price,
  CASE WHEN seed.seed_number % 4 = 0 THEN round(offer.price * 1.22, 2) END,
  offer.stock, offer.delivery_days
FROM inserted
JOIN seed ON seed.article = inserted."article" AND seed.brand_id = inserted."brandId"
CROSS JOIN LATERAL (
  VALUES
    ('Склад Север', seed.price, (seed.seed_number % 16) + 2, (seed.seed_number % 5) + 1, true),
    ('Склад Центр', seed.price + 75 + (seed.seed_number % 4) * 18, (seed.seed_number % 10) + 1, seed.seed_number % 3, seed.seed_number % 3 = 0)
) AS offer(supplier_name, price, stock, delivery_days, enabled)
JOIN "Supplier" AS supplier ON supplier."name" = offer.supplier_name
WHERE offer.enabled;

COMMIT;
