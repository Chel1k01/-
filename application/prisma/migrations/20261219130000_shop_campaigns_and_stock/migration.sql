BEGIN;

-- These are teaching offers. Catalogue sources only confirm part numbers, not stock or prices.
INSERT INTO "Supplier" ("name")
VALUES ('АвтоКонтур · учебный склад')
ON CONFLICT ("name") DO NOTHING;

WITH unavailable AS (
  SELECT part."id", part."category",
    row_number() OVER (
      PARTITION BY part."category" ORDER BY
        EXISTS (SELECT 1 FROM "ShopFit" AS fit WHERE fit."partId" = part."id"),
        md5(part."article"), part."id"
    ) AS reserve_rank
  FROM "ShopPart" AS part
  JOIN "ShopBrand" AS brand ON brand."id" = part."brandId"
  WHERE part."active" AND NOT part."demo" AND NOT part."analogOnly" AND brand."active"
    AND NOT EXISTS (
      SELECT 1 FROM "ShopOffer" AS offer
      JOIN "Supplier" AS supplier ON supplier."id" = offer."supplierId"
      WHERE offer."partId" = part."id" AND offer."stock" > 0 AND offer."active" AND supplier."active"
    )
), ranked AS (
  SELECT unavailable.*, row_number() OVER (ORDER BY reserve_rank, "category", "id") AS assortment_rank
  FROM unavailable
), campaign(category, starting_price, price_step, discount) AS (
  VALUES
    ('filters',    600,  45, 15),
    ('ignition',   900,  70, 15),
    ('brakes',    1200, 195, 12),
    ('suspension',1000, 180, 10),
    ('electrical', 800, 140,  8),
    ('other',      450, 155,  5)
), offers AS (
  SELECT ranked."id", ranked.assortment_rank, ranked.reserve_rank,
    coalesce(campaign.starting_price, 500) + ranked.reserve_rank % 39 * coalesce(campaign.price_step, 100) AS regular_price,
    CASE WHEN ranked.assortment_rank > 18 AND ranked.reserve_rank % 5 = 0 THEN coalesce(campaign.discount, 5) ELSE 0 END AS discount
  FROM ranked
  LEFT JOIN campaign ON campaign.category = ranked."category"
)
INSERT INTO "ShopOffer" ("partId", "supplierId", "price", "compareAtPrice", "stock", "deliveryDays")
SELECT offers."id", supplier."id",
  round(offers.regular_price * (100 - offers.discount) / 100.0, 2),
  CASE WHEN offers.discount > 0 THEN offers.regular_price END,
  CASE WHEN offers.assortment_rank <= 18 THEN 0 ELSE 3 + offers.reserve_rank % 18 END,
  offers.reserve_rank % 4
FROM offers
JOIN "Supplier" AS supplier ON supplier."name" = 'АвтоКонтур · учебный склад' AND supplier."active"
ON CONFLICT ("partId", "supplierId") DO NOTHING;

COMMIT;
