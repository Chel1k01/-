BEGIN;

CREATE TABLE "PriceItem" (
    "id" TEXT NOT NULL,
    "kind" "EstimateItemKind" NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT,
    "description" TEXT NOT NULL DEFAULT '',
    "price" DECIMAL(12,2) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "position" SERIAL NOT NULL,
    CONSTRAINT "PriceItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PriceItem_slug_key" ON "PriceItem"("slug");

INSERT INTO "PriceItem" ("id", "kind", "name", "slug", "description", "price") VALUES
    ('maintenance', 'WORK', 'Техническое обслуживание', 'tehobsluzhivanie', 'Плановое ТО, замена масла и фильтров.', 3500),
    ('diagnostic', 'WORK', 'Диагностика', 'diagnostika', 'Проверка двигателя, ходовой и электронных систем.', 1800),
    ('repair', 'WORK', 'Ремонт автомобиля', 'remont', 'Ремонт двигателя, подвески и тормозной системы.', 2500),
    ('tires', 'WORK', 'Шиномонтаж', 'shinomontazh', 'Сезонная замена шин и балансировка колёс.', 2200),
    ('wash', 'WORK', 'Мойка', 'moyka', 'Мойка кузова и комплексная уборка салона.', 900),
    ('body', 'WORK', 'Кузовной ремонт', 'kuzovnoy-remont', 'Удаление вмятин, локальный ремонт и покраска.', 5000),
    ('oil-filter', 'PART', 'Масляный фильтр', NULL, '', 650),
    ('air-filter', 'PART', 'Воздушный фильтр', NULL, '', 950),
    ('spark-plug', 'PART', 'Свеча зажигания', NULL, '', 500);

INSERT INTO "PriceItem" ("id", "kind", "name", "slug", "price", "active")
SELECT DISTINCT "service", 'WORK'::"EstimateItemKind", "service", 'usluga-' || md5("service"), 0, false FROM "Booking"
ON CONFLICT ("id") DO NOTHING;

ALTER TABLE "Booking" ADD CONSTRAINT "Booking_service_fkey"
    FOREIGN KEY ("service") REFERENCES "PriceItem"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "EstimateItem" ALTER COLUMN "unitPrice" TYPE DECIMAL(12,2);
ALTER TABLE "Payment" ALTER COLUMN "amount" TYPE DECIMAL(12,2);

COMMIT;
