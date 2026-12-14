BEGIN;

CREATE TEMP TABLE rio_new_catalog (
  article text, brand text, name text, category text, analog_only boolean DEFAULT false,
  PRIMARY KEY (brand, article)
) ON COMMIT DROP;

INSERT INTO rio_new_catalog (article, brand, name, category) VALUES
  ('26300-35503', 'Kia', 'Масляный фильтр', 'filters'),
  ('28113-1R100', 'Kia', 'Воздушный фильтр двигателя', 'filters'),
  ('97133-4L000', 'Kia', 'Салонный фильтр', 'filters'),
  ('18855-10060', 'Kia', 'Свеча зажигания', 'ignition'),
  ('31112-1R000', 'Kia', 'Топливный фильтр', 'filters'),
  ('51712-0U000', 'Kia', 'Передний тормозной диск 256 мм', 'brakes'),
  ('58101-4LA00', 'Kia', 'Комплект передних тормозных колодок', 'brakes'),
  ('58411-0U300', 'Kia', 'Задний тормозной диск', 'brakes'),
  ('58302-1RA30', 'Kia', 'Комплект задних тормозных колодок', 'brakes'),
  ('25281-2B030', 'Kia', 'Натяжитель приводного ремня', 'other'),
  ('54626-4L000', 'Kia', 'Отбойник переднего амортизатора', 'suspension'),
  ('39180-2B100', 'Kia', 'Датчик положения коленчатого вала', 'electrical'),
  ('26300-02503', 'Kia', 'Масляный фильтр для 1,4 MPI', 'filters'),
  ('31112-F9000', 'Kia', 'Топливный фильтр', 'filters'),
  ('58302-H5A00', 'Kia', 'Комплект задних тормозных колодок', 'brakes'),
  ('28113-H9100', 'Kia', 'Воздушный фильтр двигателя', 'filters'),
  ('26300-2M000', 'Kia', 'Масляный фильтр в сборе', 'filters'),
  ('26350-2M000', 'Kia', 'Сервисный комплект масляного фильтра', 'filters'),
  ('18871-11070', 'Kia', 'Свеча зажигания', 'ignition'),
  ('27301-2M360', 'Kia', 'Катушка зажигания', 'ignition');

INSERT INTO rio_new_catalog (article, brand, name, category, analog_only) VALUES
  ('C 25 016', 'MANN-FILTER', 'Воздушный фильтр двигателя', 'filters', true),
  ('W 7023', 'MANN-FILTER', 'Масляный фильтр для 1,4 MPI', 'filters', true);

INSERT INTO "ShopPart" ("article", "name", "category", "description", "brandId", "analogOnly")
SELECT item.article, item.name, item.category,
  'Артикул сверен по каталогу. Наличие и условия поставки уточняются у поставщика.',
  brand."id", item.analog_only
FROM rio_new_catalog AS item JOIN "ShopBrand" AS brand ON brand."name" = item.brand
ON CONFLICT ("brandId", "article") DO NOTHING;

CREATE TEMP TABLE rio_fit_catalog (
  article text, brand text, group_id text, note text
) ON COMMIT DROP;

INSERT INTO rio_fit_catalog (article, brand, group_id, note) VALUES
  ('26300-35503', 'Kia', 'qb', 'Rio III QB, бензиновые Gamma. Сверьте номер снятого фильтра или официальную замену.'),
  ('28113-1R100', 'Kia', 'qb', 'Rio III QB, бензиновые Gamma. Сверьте исполнение корпуса фильтра.'),
  ('97133-4L000', 'Kia', 'qb', 'Rio III QB. Сверьте тип рамки салонного фильтра.'),
  ('18855-10060', 'Kia', 'qb', 'Rio III QB, двигатели G4FA и G4FC. Сверьте номер свечи.'),
  ('31112-1R000', 'Kia', 'qb', 'Rio III QB. Сверьте номер фильтра и исполнение топливного модуля.'),
  ('51712-0U000', 'Kia', 'qb', 'Rio III QB, передняя ось. Сверьте исполнение и размеры тормозов.'),
  ('58101-4LA00', 'Kia', 'qb', 'Rio III QB, передняя ось. Сверьте исполнение суппорта.'),
  ('58411-0U300', 'Kia', 'qb', 'Rio III QB с задними дисковыми тормозами. Сверьте размеры и номер диска.'),
  ('58302-1RA30', 'Kia', 'qb', 'Rio III QB с задними дисковыми тормозами. Сверьте исполнение суппорта.'),
  ('25281-2B030', 'Kia', 'qb', 'Rio III QB, бензиновые Gamma. Сверьте исполнение натяжителя.'),
  ('54626-4L000', 'Kia', 'qb', 'Rio III QB, передняя ось. Сверьте амортизатор и номер отбойника.'),
  ('39180-2B100', 'Kia', 'qb', 'Rio III QB. Сверьте двигатель, разъём и исходный номер датчика.'),
  ('C 25 016', 'MANN-FILTER', 'qb', 'Кросс для 28113-1R100. Сверьте исходный номер и исполнение корпуса.'),
  ('W 811/80', 'MANN-FILTER', 'qb', 'Кросс для 26300-35503. Сверьте исходный номер.'),
  ('26300-02503', 'Kia', 'rio-fb-g4lc', 'Rio IV FB, двигатель 1,4 MPI G4LC. Сверьте номер фильтра.'),
  ('31112-F9000', 'Kia', 'fb', 'Rio IV FB. Сверьте номер фильтра и исполнение топливного модуля.'),
  ('58302-H5A00', 'Kia', 'fb', 'Rio IV FB с задними дисковыми тормозами. Сверьте исполнение суппорта.'),
  ('W 7023', 'MANN-FILTER', 'rio-fb-g4lc', 'Кросс для 26300-02503. Сверьте исходный номер фильтра.'),
  ('28113-H8100', 'Hyundai', 'fb', 'Rio IV FB, 1,4 и 1,6 MPI. Сверьте исполнение корпуса фильтра.'),
  ('97133-D1000', 'Hyundai', 'fb', 'Rio IV FB. Сверьте тип рамки салонного фильтра.'),
  ('C 26 048', 'MANN-FILTER', 'fb', 'Кросс для 28113-H8100. Сверьте исходный номер.'),
  ('CU 23 019', 'MANN-FILTER', 'fb', 'Кросс для 97133-D1000. Сверьте рамку и исходный номер.'),
  ('51720-H5000', 'Hyundai', 'fb', 'Rio IV FB, передняя ось. Сверьте исполнение ступицы.'),
  ('58350-H5A20', 'Hyundai', 'fb', 'Rio IV FB с задними барабанными тормозами.'),
  ('58101-H5A25', 'Hyundai', 'fb', 'Rio IV FB, передняя ось. Сверьте исполнение колодок и пружин.'),
  ('51712-C8000', 'Kia', 'fb', 'Rio IV FB, передняя ось. Сверьте размеры тормозов.'),
  ('58411-0U300', 'Kia', 'fb', 'Rio IV FB с задними дисковыми тормозами. Сверьте размеры и номер диска.'),
  ('54630-H5003', 'Hyundai', 'fb', 'Rio IV FB с МКПП. Сверьте метку пружины и комплектацию.'),
  ('54830-4L000', 'Hyundai', 'qb-first', 'Rio III QB, передняя ось. Сверьте длину и артикул стойки.'),
  ('28113-H9100', 'Kia', 'rio-sc-gamma-ii', 'Rio SC MY2023, 1,6 MPI Gamma II. Каталог для Северной Америки, исполнение EVAP LEV-3.'),
  ('26300-2M000', 'Kia', 'rio-sc-gamma-ii', 'Rio SC MY2023, 1,6 MPI Gamma II. Сверьте исполнение корпуса масляного фильтра.'),
  ('26350-2M000', 'Kia', 'rio-sc-gamma-ii', 'Rio SC MY2023, 1,6 MPI Gamma II. Сверьте тип корпуса и размер элемента.'),
  ('18871-11070', 'Kia', 'rio-sc-gamma-ii', 'Rio SC MY2023, 1,6 MPI Gamma II. Сверьте номер свечи.'),
  ('27301-2M360', 'Kia', 'rio-sc-gamma-ii', 'Rio SC MY2023, 1,6 MPI Gamma II. Сверьте исполнение катушки.'),
  ('28113-H8100', 'Hyundai', 'rio-sc-gamma-ii', 'Rio SC MY2023, 1,6 MPI Gamma II. В каталоге Kia указан как замена 28113-H9100. Сверьте исполнение EVAP.');

-- Narrow previously published entries to the confirmed engine for the Russian Rio IV.
UPDATE "ShopFit" AS fit SET "variant" = mapped.variant, "note" = mapped.note
FROM "ShopPart" AS part
JOIN "ShopBrand" AS brand ON brand."id" = part."brandId"
JOIN (VALUES
  ('26300-35505', 'Hyundai', 'rio-fb-g4fg', 'Rio IV FB, двигатель 1,6 MPI G4FG. Сверьте номер снятого фильтра.'),
  ('26300-35504', 'Kia', 'rio-fb-g4fg', 'Rio IV FB, двигатель 1,6 MPI G4FG. Сверьте номер снятого фильтра.'),
  ('18855-10061', 'Hyundai', 'rio-fb-g4fg', 'Rio IV FB, двигатель 1,6 MPI G4FG. Сверьте номер свечи.'),
  ('18844-10060', 'Kia', 'rio-fb-g4lc', 'Rio IV FB, двигатель 1,4 MPI G4LC. Сверьте номер свечи.'),
  ('55330-H5000', 'Kia', 'rio-fb-g4fg', 'Rio IV FB, 1,6 MPI с АКПП. Сверьте метку пружины.'),
  ('W 811/80', 'MANN-FILTER', 'rio-fb-g4fg', 'Кросс для 26300-35504 и 26300-35505. Сверьте исходный номер фильтра.')
) AS mapped(article, brand, variant, note) ON mapped.article = part."article" AND mapped.brand = brand."name"
WHERE fit."partId" = part."id" AND fit."make" = 'Kia' AND fit."model" = 'Rio'
  AND fit."verificationRequired" AND fit."variant" IS NULL AND fit."fromYear" >= 2017;

INSERT INTO "ShopFit" ("partId", "make", "model", "fromYear", "toYear", "note", "verificationRequired", "variant")
SELECT part."id", 'Kia', 'Rio', generation.first_year, generation.last_year, item.note, true, generation.variant
FROM rio_fit_catalog AS item
JOIN "ShopBrand" AS brand ON brand."name" = item.brand
JOIN "ShopPart" AS part ON part."brandId" = brand."id" AND part."article" = item.article
JOIN (VALUES
  ('qb', 'rio-qb-g4fa', 2013, 2017), ('qb', 'rio-qb-g4fc', 2013, 2017),
  ('qb-first', 'rio-qb-g4fa', 2013, 2015), ('qb-first', 'rio-qb-g4fc', 2013, 2015),
  ('fb', 'rio-fb-g4lc', 2017, 2022), ('fb', 'rio-fb-g4fg', 2017, 2022),
  ('sc', 'rio-sc-gamma-ii', 2023, 2023)
) AS generation(group_id, variant, first_year, last_year)
  ON item.group_id IN (generation.group_id, generation.variant)
WHERE NOT EXISTS (
  SELECT 1 FROM "ShopFit" AS fit WHERE fit."partId" = part."id"
    AND fit."make" = 'Kia' AND fit."model" = 'Rio' AND fit."variant" = generation.variant
    AND fit."fromYear" = generation.first_year AND fit."toYear" = generation.last_year
);

INSERT INTO "ShopAnalog" ("sourceId", "analogId")
SELECT original."id", alternative."id"
FROM (VALUES ('28113-1R100', 'C 25 016'), ('26300-35503', 'W 811/80'),
  ('26300-02503', 'W 7023')) AS link(original, alternative)
JOIN "ShopBrand" AS kia ON kia."name" = 'Kia'
JOIN "ShopBrand" AS mann ON mann."name" = 'MANN-FILTER'
JOIN "ShopPart" AS original ON original."brandId" = kia."id" AND original."article" = link.original
JOIN "ShopPart" AS alternative ON alternative."brandId" = mann."id" AND alternative."article" = link.alternative
ON CONFLICT DO NOTHING;

COMMIT;
