BEGIN;

CREATE TEMP TABLE mobis_verified_fit (
  article text NOT NULL,
  configuration text NOT NULL,
  note text NOT NULL,
  PRIMARY KEY (article, configuration)
) ON COMMIT DROP;

-- Exact OEM numbers from the linked catalogues in docs/parts-catalog-sources.md.
-- Match only the variants and equipment supported by each source.
INSERT INTO mobis_verified_fit (article, configuration, note) VALUES
  ('21355-2F000', 'sl-awd', 'Передний сальник коленвала D4HA. Каталог PartSouq, узел передней крышки, и кросс BGA OS7382. Сверьте номер снятой детали.'),
  ('24386-2F000', 'sl-at', 'Башмак натяжителя цепи ГРМ B. Каталог PartSouq для Sportage SL 2013, D4HA, 4WD, 6-ступенчатая АКПП.'),
  ('46321-3B000', 'sl-at', 'Фильтр масла гидроблока шестиступенчатой АКПП. Каталог PartSouq, Sportage SL 2013 D4HA 4WD. Сверьте исполнение коробки.'),
  ('51715-3U000', 'sl-at', 'Передний левый поворотный кулак. Схема передней оси PartSouq для SL 2013 D4HA 4WD с АКПП. Сверьте сторону и исполнение ступицы.'),
  ('51716-3U000', 'sl-at', 'Передний правый поворотный кулак. Схема передней оси PartSouq для SL 2013 D4HA 4WD с АКПП. Сверьте сторону и исполнение ступицы.'),
  ('51718-26500', 'sl-at', 'Стопорное кольцо передней ступицы. Схема передней оси PartSouq для SL 2013 D4HA 4WD с АКПП.'),
  ('51720-38110', 'sl-at', 'Подшипник передней ступицы. Схема передней оси PartSouq для SL 2013 D4HA 4WD с АКПП. Сверьте исполнение ступицы.'),
  ('51750-3K000', 'sl-at', 'Передняя ступица. Схема передней оси PartSouq для SL 2013 D4HA 4WD с АКПП. Сверьте исполнение ступицы.'),
  ('51752-07000', 'sl-at', 'Шпилька передней ступицы. Схема передней оси PartSouq для SL 2013 D4HA 4WD с АКПП.'),
  ('51720-2J001', 'sl-at', 'Внутренний подшипник задней ступицы. Схема задней оси PartSouq для SL 2013 D4HA 4WD с АКПП.'),
  ('52710-2E500', 'sl-at', 'Задняя ступица. Схема задней оси PartSouq для SL 2013 D4HA 4WD с АКПП. Сверьте исполнение задней оси.'),
  ('52720-3W100', 'sl-at', 'Цапфа задней оси, правая. Схема задней оси PartSouq для SL 2013 D4HA 4WD с АКПП. Сверьте сторону и исполнение оси.'),
  ('54530-3S000', 'sl-at', 'Шаровая опора переднего нижнего рычага. Схема подрамника PartSouq для SL 2013 D4HA 4WD с АКПП. Сверьте рычаг.'),
  ('54551-2S000', 'sl-awd', 'Сайлентблок переднего нижнего рычага. Схема PartSouq и кросс Blue Print ADBP800095 для Sportage SL 2.0 CRDi D4HA AWD. Сверьте рычаг.'),
  ('22441-2B002', 'qb', 'Прокладка клапанной крышки Rio III с двигателем G4FA или G4FC. Каталоги PartSouq и LUZAR LES 20801. Сверьте номер и исполнение крышки.'),
  ('24321-2B000', 'qb', 'Цепь ГРМ Rio III с двигателем G4FA или G4FC. Кросс ET Engineteam RS0052. Сверьте исходный каталожный номер цепи.'),
  ('97133-D3000', 'fb', 'Салонный фильтр Rio IV FB для G4LC и G4FG. Кросс MANN-FILTER CU 23 019. Сверьте размер и номер установленного фильтра.'),
  ('25336-C8000', 'sc', 'Нижняя опора радиатора. Схема охлаждения KiaPartsNow для Rio SC MY2023, 1,6 MPI Gamma II.'),
  ('51752-07000', 'sc', 'Шпилька передней ступицы. Схема KiaPartsNow для Rio SC MY2023, 1,6 MPI Gamma II, с ABS и LEV-3 ULEV 125. Сверьте оснащение.'),
  ('97133-F2000', 'sc', 'Салонный фильтр. Схема отопителя KiaPartsNow для Rio SC MY2023, 1,6 MPI Gamma II. Сверьте исполнение климатической установки.');

-- Preserve existing verified rules, licensed photos, prices, and stock.
WITH variants (configuration, model, variant, model_from, model_to) AS (
  VALUES
    ('sl-at', 'Sportage', 'sportage-sl-d4ha-4wd-at', 2013, 2013),
    ('sl-awd', 'Sportage', 'sportage-sl-d4ha-4wd-at', 2013, 2013),
    ('sl-awd', 'Sportage', 'sportage-sl-d4ha-4wd-mt', 2013, 2013),
    ('qb', 'Rio', 'rio-qb-g4fa', 2013, 2017),
    ('qb', 'Rio', 'rio-qb-g4fc', 2013, 2017),
    ('fb', 'Rio', 'rio-fb-g4lc', 2017, 2022),
    ('fb', 'Rio', 'rio-fb-g4fg', 2017, 2022),
    ('sc', 'Rio', 'rio-sc-gamma-ii', 2023, 2023)
)
INSERT INTO "ShopFit" ("partId", "make", "model", "fromYear", "toYear", "note", "verificationRequired", "variant")
SELECT part."id", 'Kia', v.model, v.model_from, v.model_to, proof.note, true, v.variant
FROM mobis_verified_fit AS proof
JOIN "ShopPart" AS part ON part."article" = proof.article AND NOT part."demo" AND NOT part."analogOnly"
JOIN "ShopBrand" AS brand ON brand."id" = part."brandId" AND brand."name" = 'Hyundai / Kia Mobis'
JOIN variants AS v ON v.configuration = proof.configuration
WHERE NOT EXISTS (
  SELECT 1 FROM "ShopFit" AS fit
  WHERE fit."partId" = part."id" AND fit."make" = 'Kia' AND fit."model" = v.model AND fit."variant" = v.variant
    AND fit."fromYear" IS NOT DISTINCT FROM v.model_from AND fit."toYear" IS NOT DISTINCT FROM v.model_to
);

UPDATE "ShopPart" AS part
SET "name" = coalesce(corrected.name, part."name"),
    "photoSet" = coalesce(part."photoSet", corrected.photo_set)
FROM "ShopBrand" AS brand, (VALUES
  ('21355-2F000', 'Сальник коленвала передний', NULL),
  ('24321-2B000', NULL, 'timing-chain'),
  ('52710-2E500', NULL, 'wheel-hub'),
  ('97133-D3000', 'Салонный фильтр', 'cabin-filter'),
  ('97133-F2000', 'Салонный фильтр', 'cabin-filter')
) AS corrected(article, name, photo_set)
WHERE brand."id" = part."brandId" AND brand."name" = 'Hyundai / Kia Mobis'
  AND part."article" = corrected.article AND NOT part."demo" AND NOT part."analogOnly";

COMMIT;
