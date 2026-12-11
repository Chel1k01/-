BEGIN;
-- CreateEnum
CREATE TYPE "ShopStatus" AS ENUM ('NEW', 'CHECKING', 'CONFIRMED', 'READY', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ShopMethod" AS ENUM ('PICKUP', 'DELIVERY');

-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "year" INTEGER;

-- CreateTable
CREATE TABLE "ShopBrand" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ShopBrand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopPart" (
    "id" SERIAL NOT NULL,
    "article" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "demo" BOOLEAN NOT NULL DEFAULT false,
    "brandId" INTEGER NOT NULL,

    CONSTRAINT "ShopPart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopFit" (
    "id" SERIAL NOT NULL,
    "partId" INTEGER NOT NULL,
    "make" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "fromYear" INTEGER,
    "toYear" INTEGER,
    "note" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "ShopFit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopOffer" (
    "id" SERIAL NOT NULL,
    "partId" INTEGER NOT NULL,
    "supplierId" INTEGER NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "stock" INTEGER NOT NULL,
    "deliveryDays" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ShopOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopPickup" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ShopPickup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopOrder" (
    "id" SERIAL NOT NULL,
    "key" UUID NOT NULL,
    "accountId" INTEGER,
    "owner" TEXT,
    "status" "ShopStatus" NOT NULL DEFAULT 'NEW',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "method" "ShopMethod" NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "pickupId" INTEGER,
    "pickup" TEXT,
    "address" TEXT,
    "vehicleMake" TEXT,
    "vehicleModel" TEXT,
    "vehicleYear" INTEGER,
    "vehicleVin" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "managerNote" TEXT NOT NULL DEFAULT '',
    "total" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopOrderItem" (
    "id" SERIAL NOT NULL,
    "orderId" INTEGER NOT NULL,
    "offerId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "article" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "supplier" TEXT NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "deliveryDays" INTEGER NOT NULL,
    "compatibility" TEXT NOT NULL,

    CONSTRAINT "ShopOrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopOrderEvent" (
    "id" SERIAL NOT NULL,
    "orderId" INTEGER NOT NULL,
    "status" "ShopStatus" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "ShopOrderEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShopBrand_name_key" ON "ShopBrand"("name");

-- CreateIndex
CREATE INDEX "ShopPart_active_category_idx" ON "ShopPart"("active", "category");

-- CreateIndex
CREATE UNIQUE INDEX "ShopPart_brandId_article_key" ON "ShopPart"("brandId", "article");

-- CreateIndex
CREATE INDEX "ShopFit_partId_idx" ON "ShopFit"("partId");

-- CreateIndex
CREATE INDEX "ShopOffer_supplierId_idx" ON "ShopOffer"("supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "ShopOffer_partId_supplierId_key" ON "ShopOffer"("partId", "supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "ShopPickup_name_key" ON "ShopPickup"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ShopOrder_key_key" ON "ShopOrder"("key");

-- CreateIndex
CREATE INDEX "ShopOrder_accountId_id_idx" ON "ShopOrder"("accountId", "id");

-- CreateIndex
CREATE INDEX "ShopOrder_owner_id_idx" ON "ShopOrder"("owner", "id");

-- CreateIndex
CREATE INDEX "ShopOrder_status_id_idx" ON "ShopOrder"("status", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ShopOrderItem_orderId_offerId_key" ON "ShopOrderItem"("orderId", "offerId");

-- CreateIndex
CREATE INDEX "ShopOrderEvent_orderId_id_idx" ON "ShopOrderEvent"("orderId", "id");

-- AddForeignKey
ALTER TABLE "ShopPart" ADD CONSTRAINT "ShopPart_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "ShopBrand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopFit" ADD CONSTRAINT "ShopFit_partId_fkey" FOREIGN KEY ("partId") REFERENCES "ShopPart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopOffer" ADD CONSTRAINT "ShopOffer_partId_fkey" FOREIGN KEY ("partId") REFERENCES "ShopPart"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopOffer" ADD CONSTRAINT "ShopOffer_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopOrder" ADD CONSTRAINT "ShopOrder_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopOrder" ADD CONSTRAINT "ShopOrder_pickupId_fkey" FOREIGN KEY ("pickupId") REFERENCES "ShopPickup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopOrderItem" ADD CONSTRAINT "ShopOrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ShopOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopOrderItem" ADD CONSTRAINT "ShopOrderItem_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "ShopOffer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopOrderEvent" ADD CONSTRAINT "ShopOrderEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ShopOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;



ALTER TABLE "ShopFit" ADD CONSTRAINT "ShopFit_make_check" CHECK ("make" IN ('Hyundai', 'Kia'));
ALTER TABLE "ShopFit" ADD CONSTRAINT "ShopFit_years_check" CHECK ("fromYear" <= "toYear");
ALTER TABLE "ShopOffer" ADD CONSTRAINT "ShopOffer_values_check"
  CHECK ("price" > 0 AND "stock" >= 0 AND "deliveryDays" >= 0);
ALTER TABLE "ShopOrder" ADD CONSTRAINT "ShopOrder_owner_check"
  CHECK (("accountId" IS NULL) <> ("owner" IS NULL));
ALTER TABLE "ShopOrderItem" ADD CONSTRAINT "ShopOrderItem_values_check"
  CHECK ("unitPrice" > 0 AND "quantity" > 0 AND "deliveryDays" >= 0);

INSERT INTO "ShopBrand" ("name") VALUES ('Контур Деталь');
INSERT INTO "ShopPickup" ("name","address") VALUES ('АвтоКонтур','Москва, точный адрес подтвердит менеджер');
INSERT INTO "Supplier" ("name") VALUES ('Склад Север'), ('Склад Центр') ON CONFLICT ("name") DO NOTHING;

WITH seed(article,name,category,description,first_price,second_price) AS (VALUES
  ('AC-1014','Масляный фильтр','filters','Сменный фильтр для системы смазки двигателя.',650.00,735.50),
  ('AC-1020','Воздушный фильтр','filters','Фильтрующий элемент системы впуска.',950.00,1040.00),
  ('AC-1025','Фильтр салона','filters','Фильтрующий элемент вентиляции салона.',790.00,850.00),
  ('AC-2016','Свеча зажигания','ignition','Свеча для системы зажигания бензинового двигателя.',500.00,570.00),
  ('AC-3020','Передние тормозные колодки','brakes','Комплект накладок для передней оси.',2690.00,2910.00),
  ('AC-3075','Тормозной диск','brakes','Вентилируемый тормозной диск.',2850.00,3020.00)
), inserted AS (
  INSERT INTO "ShopPart" ("article","name","category","description","brandId","demo")
  SELECT seed.article,seed.name,seed.category,seed.description,"ShopBrand"."id",true
  FROM seed CROSS JOIN "ShopBrand" WHERE "ShopBrand"."name" = 'Контур Деталь'
  RETURNING "id","article"
)
INSERT INTO "ShopOffer" ("partId","supplierId","price","stock","deliveryDays")
SELECT inserted."id","Supplier"."id",offer.price,offer.stock,offer.delivery
FROM inserted JOIN seed ON seed.article = inserted."article"
CROSS JOIN LATERAL (VALUES ('Склад Север',seed.first_price,12,3),('Склад Центр',seed.second_price,4,1))
  AS offer(supplier_name,price,stock,delivery)
JOIN "Supplier" ON "Supplier"."name" = offer.supplier_name;

INSERT INTO "ShopFit" ("partId","make","model","fromYear","toYear","note")
SELECT "ShopPart"."id",fit.make,fit.model,fit.first_year,fit.last_year,
  'Демонстрационная применимость по модели и году. Модификацию и номер детали уточнит менеджер.'
FROM (VALUES
  ('AC-1014','Hyundai','Solaris',2017,2022), ('AC-1014','Kia','Rio',2017,2022),
  ('AC-1020','Hyundai','Creta',2016,2021), ('AC-1020','Kia','Seltos',2020,2024),
  ('AC-1025','Hyundai','Tucson',2021,2025), ('AC-1025','Kia','Sportage',2022,2025),
  ('AC-2016','Hyundai','Solaris',2017,2022), ('AC-2016','Kia','Rio',2017,2022),
  ('AC-3020','Hyundai','Santa Fe',2018,2023), ('AC-3020','Kia','Sorento',2020,2025),
  ('AC-3075','Hyundai','Santa Fe',2018,2023), ('AC-3075','Kia','Sorento',2020,2025)
) AS fit(article,make,model,first_year,last_year) JOIN "ShopPart" ON "ShopPart"."article" = fit.article;

COMMIT;

