BEGIN;

ALTER TABLE "ShopFit" ADD COLUMN "variant" TEXT;

CREATE TEMP TABLE sportage_sl_parts (
  article text PRIMARY KEY, brand text, name text, category text, photos text, price numeric,
  gearbox text, note text, analog boolean
) ON COMMIT DROP;

INSERT INTO sportage_sl_parts VALUES
  ('28113-2S000', 'Kia', 'Воздушный фильтр двигателя', 'filters', 'air-filter', 1750, NULL,
    'Для двигателя 2.0 CRDi D4HA. Сверьте исполнение корпуса фильтра.', false),
  ('26320-2F000', 'Kia', 'Элемент масляного фильтра 2.0 CRDi', 'filters', NULL, 1480, NULL,
    'Элемент масляного фильтра D4HA. Номер из двух исполнений подтверждают по корпусу и дате выпуска.', false),
  ('26320-2F100', 'Kia', 'Элемент масляного фильтра 2.0 CRDi', 'filters', NULL, 1700, 'at',
    'Подтверждён для отдельных исполнений D4HA с 6-ступенчатой АКПП. Сверьте номер снятой детали.', false),
  ('31922-4H000', 'Kia', 'Топливный фильтр дизельного двигателя', 'filters', NULL, 2600, NULL,
    'Для топливной системы D4HA. Сверьте исполнение фильтра и датчика воды.', false),
  ('47800-3B520', 'Kia', 'Муфта подключения полного привода', 'other', NULL, 59000, 'at',
    'Каталожный вариант для 2.0 CRDi с 6-ступенчатой АКПП и 4WD. Сверьте дату выпуска и номер муфты.', false),
  ('49500-3W000', 'Kia', 'Привод переднего левого колеса', 'other', NULL, 29000, 'at',
    'Левый передний привод для 2.0 CRDi с 6-ступенчатой АКПП и 4WD. Сверьте исходный номер.', false),
  ('49500-3W100', 'Kia', 'Привод переднего левого колеса', 'other', NULL, 28500, 'mt',
    'Левый передний привод для 2.0 CRDi с 6-ступенчатой МКПП и 4WD. Сверьте исходный номер.', false),
  ('C 26 013', 'MANN-FILTER', 'Воздушный фильтр двигателя', 'filters', 'air-filter', 1390, NULL,
    'Кросс-номер для 28113-2S000 из каталога MANN-FILTER.', true),
  ('HU 7027 Z', 'MANN-FILTER', 'Элемент масляного фильтра 2.0 CRDi', 'filters', NULL, 1150, NULL,
    'Кросс-номер для 26320-2F000 и 26320-2F100 из каталога MANN-FILTER.', true),
  ('WK 8019/1', 'MANN-FILTER', 'Топливный фильтр дизельного двигателя', 'filters', NULL, 2050, NULL,
    'Кросс-номер для 31922-4H000 из каталога MANN-FILTER.', true);

CREATE TEMP TABLE sportage_sl_new ON COMMIT DROP AS
WITH added AS (
  INSERT INTO "ShopPart" ("article", "name", "category", "description", "photoSet", "brandId", "analogOnly")
  SELECT item.article, item.name, item.category,
    'Артикул сверен по каталогу. Цена, наличие и срок поставки приведены для учебного магазина.',
    item.photos, brand."id", item.analog
  FROM sportage_sl_parts AS item JOIN "ShopBrand" AS brand ON brand."name" = item.brand
  ON CONFLICT ("brandId", "article") DO NOTHING
  RETURNING "id", "article"
)
SELECT * FROM added;

INSERT INTO "ShopFit" ("partId", "make", "model", "fromYear", "toYear", "note", "verificationRequired", "variant")
SELECT part."id", 'Kia', 'Sportage', 2013, 2013, item.note, true, 'sportage-sl-d4ha-4wd-' || gearbox.code
FROM sportage_sl_new AS part JOIN sportage_sl_parts AS item USING (article)
JOIN (VALUES ('mt'), ('at')) AS gearbox(code) ON item.gearbox IS NULL OR item.gearbox = gearbox.code;

INSERT INTO "ShopAnalog" ("sourceId", "analogId")
SELECT original."id", alternative."id"
FROM (VALUES ('28113-2S000', 'C 26 013'), ('26320-2F000', 'HU 7027 Z'),
  ('26320-2F100', 'HU 7027 Z'), ('31922-4H000', 'WK 8019/1')) AS link(original, alternative)
JOIN sportage_sl_new AS original ON original."article" = link.original
JOIN sportage_sl_new AS alternative ON alternative."article" = link.alternative;

INSERT INTO "ShopOffer" ("partId", "supplierId", "price", "stock", "deliveryDays")
SELECT part."id", supplier."id", item.price + listing.surcharge,
  CASE WHEN item.category = 'filters' THEN listing.stock ELSE 1 END, listing.days
FROM sportage_sl_new AS part JOIN sportage_sl_parts AS item USING (article)
CROSS JOIN (VALUES ('Склад Север', 0, 7, 3), ('Склад Центр', 180, 3, 1)) AS listing(supplier, surcharge, stock, days)
JOIN "Supplier" AS supplier ON supplier."name" = listing.supplier;

COMMIT;
