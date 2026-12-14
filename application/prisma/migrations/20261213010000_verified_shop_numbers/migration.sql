BEGIN;

ALTER TABLE "ShopFit" ADD COLUMN "verificationRequired" BOOLEAN NOT NULL DEFAULT false;

INSERT INTO "ShopBrand" ("name") VALUES ('MANN-FILTER') ON CONFLICT ("name") DO NOTHING;

CREATE TEMP TABLE verified_catalog_parts (
  article text PRIMARY KEY, brand text, name text, category text, photos text, price numeric, analog boolean DEFAULT false
) ON COMMIT DROP;

INSERT INTO verified_catalog_parts (article, brand, name, category, photos, price, analog) VALUES
  ('26300-35505', 'Hyundai', 'Масляный фильтр', 'filters', 'oil-filter', 1050, false),
  ('26300-35504', 'Kia', 'Масляный фильтр', 'filters', 'oil-filter', 990, false),
  ('28113-H8100', 'Hyundai', 'Воздушный фильтр двигателя', 'filters', 'air-filter', 1740, false),
  ('97133-D1000', 'Hyundai', 'Салонный фильтр', 'filters', 'cabin-filter', 1430, false),
  ('18855-10061', 'Hyundai', 'Свеча зажигания для 1,6 MPI', 'ignition', 'spark-plug', 680, false),
  ('18844-10060', 'Kia', 'Свеча зажигания для 1,4 MPI', 'ignition', 'spark-plug', 1480, false),
  ('51720-H5000', 'Hyundai', 'Подшипник передней ступицы', 'suspension', NULL, 2980, false),
  ('58350-H5A20', 'Hyundai', 'Комплект задних барабанных колодок', 'brakes', NULL, 4350, false),
  ('58101-P2A00', 'Kia', 'Комплект передних колодок для тормозов 17″', 'brakes', 'brake-pads', 6420, false),
  ('51712-R5000', 'Kia', 'Передний тормозной диск для тормозов 17″', 'brakes', 'brake-disc', 5500, false),
  ('28113-M4000', 'Hyundai', 'Воздушный фильтр двигателя', 'filters', 'air-filter', 1600, false),
  ('28113-Q5000', 'Kia', 'Воздушный фильтр двигателя', 'filters', 'air-filter', 1970, false),
  ('97133-N9100', 'Kia', 'Салонный фильтр', 'filters', 'cabin-filter', 2150, false),
  ('28113-D3300', 'Kia', 'Воздушный фильтр двигателя', 'filters', 'air-filter', 1930, false),
  ('28113-A9100', 'Kia', 'Воздушный фильтр двигателя', 'filters', 'air-filter', 2250, false),
  ('28113-3X000', 'Kia', 'Воздушный фильтр двигателя', 'filters', 'air-filter', 1620, false),
  ('54830-4L000', 'Hyundai', 'Стойка переднего стабилизатора', 'suspension', 'suspension', 1850, false),
  ('58101-H5A25', 'Hyundai', 'Комплект передних тормозных колодок', 'brakes', 'brake-pads', 4750, false),
  ('51712-C8000', 'Kia', 'Передний тормозной диск', 'brakes', 'brake-disc', 3880, false),
  ('55330-H5000', 'Kia', 'Пружина задней подвески', 'suspension', NULL, 3600, false),
  ('54630-H5003', 'Hyundai', 'Пружина передней подвески', 'suspension', NULL, 3900, false),
  ('C 26 048', 'MANN-FILTER', 'Воздушный фильтр двигателя', 'filters', 'air-filter', 1380, true),
  ('C 24 071', 'MANN-FILTER', 'Воздушный фильтр двигателя', 'filters', 'air-filter', 1230, true),
  ('C 24 090', 'MANN-FILTER', 'Воздушный фильтр двигателя', 'filters', 'air-filter', 1540, true),
  ('W 811/80', 'MANN-FILTER', 'Масляный фильтр', 'filters', 'oil-filter', 810, true),
  ('CU 23 019', 'MANN-FILTER', 'Салонный фильтр', 'filters', 'cabin-filter', 1120, true),
  ('CU 23 033', 'MANN-FILTER', 'Салонный фильтр', 'filters', 'cabin-filter', 1640, true);

CREATE TEMP TABLE verified_catalog_new ON COMMIT DROP AS
WITH added AS (
  INSERT INTO "ShopPart" ("article", "name", "category", "description", "photoSet", "brandId", "analogOnly")
  SELECT item.article, item.name, item.category,
    'Артикул сверен по каталогу. Цена, наличие и срок поставки приведены для учебного магазина.',
    item.photos, brand."id", item.analog
  FROM verified_catalog_parts AS item JOIN "ShopBrand" AS brand ON brand."name" = item.brand
  ON CONFLICT ("brandId", "article") DO NOTHING
  RETURNING "id", "article"
)
SELECT * FROM added;

INSERT INTO "ShopFit" ("partId", "make", "model", "fromYear", "toYear", "note", "verificationRequired")
SELECT part."id", fit.make, fit.model, fit.first_year, fit.last_year, fit.note, true
FROM verified_catalog_new AS part JOIN (VALUES
  ('26300-35505', 'Hyundai', 'Solaris', 2017, 2022, 'Solaris II HCR, бензиновый двигатель. Сверьте номер снятой детали.'),
  ('26300-35505', 'Kia', 'Rio', 2017, 2022, 'Rio IV FB, бензиновый двигатель. Сверьте номер снятой детали.'),
  ('26300-35505', 'Hyundai', 'Creta', 2016, 2021, 'Creta I, бензиновый двигатель. Уточните модификацию.'),
  ('26300-35504', 'Kia', 'Rio', 2018, 2018, 'Rio IV FB, 1,6 MPI Gamma.'),
  ('28113-H8100', 'Hyundai', 'Solaris', 2017, 2022, 'Solaris II HCR. Уточните комплектацию.'),
  ('28113-H8100', 'Kia', 'Rio', 2017, 2022, 'Rio IV FB. Уточните комплектацию.'),
  ('97133-D1000', 'Kia', 'Rio', 2017, 2022, 'Rio IV FB. Сверьте тип салонного фильтра.'),
  ('97133-D1000', 'Hyundai', 'Solaris', 2017, 2022, 'Solaris II HCR. Сверьте тип салонного фильтра.'),
  ('97133-D1000', 'Hyundai', 'Creta', 2016, 2021, 'Creta I. Сверьте тип салонного фильтра.'),
  ('18855-10061', 'Hyundai', 'Solaris', 2017, 2020, 'Solaris II HCR, 1,6 MPI G4FG.'),
  ('18855-10061', 'Kia', 'Rio', 2017, 2022, 'Rio IV FB, 1,6 MPI G4FG.'),
  ('18844-10060', 'Hyundai', 'Solaris', 2017, 2022, 'Solaris II HCR, 1,4 MPI G4LC.'),
  ('18844-10060', 'Kia', 'Rio', 2017, 2022, 'Rio IV FB, 1,4 MPI G4LC.'),
  ('51720-H5000', 'Hyundai', 'Solaris', 2020, 2022, 'Solaris II HCR, передняя ось, исполнение с ABS.'),
  ('51720-H5000', 'Kia', 'Rio', 2017, 2022, 'Rio IV FB, передняя ось. Уточните исполнение ступицы.'),
  ('58350-H5A20', 'Hyundai', 'Solaris', 2017, 2020, 'Solaris II HCR, задние барабанные тормоза.'),
  ('58350-H5A20', 'Kia', 'Rio', 2017, 2022, 'Rio IV FB, задние барабанные тормоза.'),
  ('58101-P2A00', 'Kia', 'Sorento', 2021, 2021, 'Sorento MQ4, передние тормоза 17″. Уточните рынок и размер тормозов.'),
  ('58101-P2A00', 'Hyundai', 'Santa Fe', 2021, 2021, 'Santa Fe TM, передние тормоза 17″. Уточните рынок и размер тормозов.'),
  ('51712-R5000', 'Kia', 'Sorento', 2021, 2021, 'Sorento MQ4, передние тормоза 17″. Уточните рынок и размер тормозов.'),
  ('51712-R5000', 'Hyundai', 'Santa Fe', 2021, 2021, 'Santa Fe TM, передние тормоза 17″. Уточните рынок и размер тормозов.'),
  ('28113-M4000', 'Hyundai', 'Creta', 2016, 2021, 'Creta I, 1,6 MPI. Сверьте исполнение корпуса фильтра.'),
  ('28113-Q5000', 'Kia', 'Seltos', 2021, 2024, 'Подтверждён для американского каталога. Сверьте двигатель и рынок.'),
  ('97133-N9100', 'Kia', 'Sportage', 2022, 2025, 'Sportage NQ5. Уточните рынок и тип салонного фильтра.'),
  ('97133-N9100', 'Hyundai', 'Tucson', 2022, 2025, 'Tucson NX4, отдельные исполнения. Уточните рынок и тип фильтра.'),
  ('28113-D3300', 'Kia', 'Sportage', 2018, 2021, 'Sportage QL, отдельные бензиновые исполнения. Сверьте двигатель.'),
  ('28113-A9100', 'Kia', 'Sorento', 2018, 2018, 'Sorento UM, двигатель G6DC. Сверьте рынок.'),
  ('28113-3X000', 'Kia', 'Cerato', 2013, 2016, 'Cerato YD, 1,6 MPI Gamma.'),
  ('54830-4L000', 'Hyundai', 'Solaris', 2011, 2014, 'Solaris I RB, передняя подвеска.'),
  ('54830-4L000', 'Kia', 'Rio', 2011, 2015, 'Rio III QB, передняя подвеска.'),
  ('58101-H5A25', 'Hyundai', 'Solaris', 2017, 2020, 'Solaris II HCR, исполнение колодок с отверстиями под пружины.'),
  ('58101-H5A25', 'Kia', 'Rio', 2017, 2020, 'Rio IV FB, исполнение колодок с отверстиями под пружины.'),
  ('51712-C8000', 'Hyundai', 'Solaris', 2017, 2020, 'Solaris II HCR, передняя ось. Сверьте исполнение тормозов.'),
  ('51712-C8000', 'Kia', 'Rio', 2017, 2020, 'Rio IV FB, передняя ось. Сверьте исполнение тормозов.'),
  ('55330-H5000', 'Hyundai', 'Solaris', 2019, 2019, 'Solaris II HCR, задняя ось. Сверьте метку пружины.'),
  ('55330-H5000', 'Kia', 'Rio', 2018, 2018, 'Rio IV FB, 1,6 MPI с АКПП. Сверьте метку пружины.'),
  ('54630-H5003', 'Hyundai', 'Solaris', 2020, 2022, 'Solaris II HCR FL, 1,4 MPI с МКПП. Сверьте метку пружины.'),
  ('54630-H5003', 'Kia', 'Rio', 2017, 2020, 'Rio IV FB, отдельные исполнения. Сверьте метку пружины.')
) AS fit(article, make, model, first_year, last_year, note) USING (article);

CREATE TEMP TABLE verified_catalog_cross (original text, alternative text) ON COMMIT DROP;
INSERT INTO verified_catalog_cross (original, alternative) VALUES
  ('28113-H8100', 'C 26 048'), ('26300-35505', 'W 811/80'),
  ('26300-35504', 'W 811/80'), ('97133-D1000', 'CU 23 019'),
  ('28113-M4000', 'C 24 071'), ('28113-Q5000', 'C 24 090'), ('97133-N9100', 'CU 23 033');

INSERT INTO "ShopFit" ("partId", "make", "model", "fromYear", "toYear", "note", "verificationRequired")
SELECT DISTINCT alternative."id", fit."make", fit."model", fit."fromYear", fit."toYear",
  'Кросс-номер указан в каталоге MANN-FILTER. Перед заказом сверяют исходный артикул и комплектацию.', true
FROM verified_catalog_cross AS link
JOIN verified_catalog_new AS original ON original."article" = link.original
JOIN verified_catalog_new AS alternative ON alternative."article" = link.alternative
JOIN "ShopFit" AS fit ON fit."partId" = original."id";

INSERT INTO "ShopAnalog" ("sourceId", "analogId")
SELECT original."id", alternative."id"
FROM verified_catalog_cross AS link
JOIN verified_catalog_new AS original ON original."article" = link.original
JOIN verified_catalog_new AS alternative ON alternative."article" = link.alternative;

INSERT INTO "ShopOffer" ("partId", "supplierId", "price", "compareAtPrice", "stock", "deliveryDays")
SELECT part."id", supplier."id", item.price + listing.surcharge,
  CASE WHEN listing.surcharge = 0 AND part."id" % 3 = 0 THEN item.price + 260 END, listing.stock, listing.days
FROM verified_catalog_new AS part JOIN verified_catalog_parts AS item USING (article)
CROSS JOIN (VALUES ('Склад Север', 0, 8, 3), ('Склад Центр', 150, 4, 1)) AS listing(supplier, surcharge, stock, days)
JOIN "Supplier" AS supplier ON supplier."name" = listing.supplier;

COMMIT;
