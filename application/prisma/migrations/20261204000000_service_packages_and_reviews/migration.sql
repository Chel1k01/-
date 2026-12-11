BEGIN;

CREATE TYPE "ServiceCategory" AS ENUM ('MAINTENANCE', 'DIAGNOSTICS', 'REPAIR', 'TIRES', 'WASH', 'BODY', 'OTHER');

ALTER TABLE "PriceItem"
    ADD COLUMN "category" "ServiceCategory" NOT NULL DEFAULT 'OTHER',
    ADD COLUMN "publicPartsPrice" DECIMAL(12,2) NOT NULL DEFAULT 0 CHECK ("publicPartsPrice" >= 0),
    ADD COLUMN "durationMinutes" INTEGER CHECK ("durationMinutes" > 0),
    ADD COLUMN "demoPrice" BOOLEAN NOT NULL DEFAULT false;

UPDATE "PriceItem" AS item
SET "category" = details.category::"ServiceCategory", "durationMinutes" = details.duration
FROM (VALUES
    ('maintenance', 'MAINTENANCE', 60),
    ('diagnostic', 'DIAGNOSTICS', 45),
    ('repair', 'REPAIR', 120),
    ('tires', 'TIRES', 45),
    ('wash', 'WASH', 45),
    ('body', 'BODY', 240)
) AS details(id, category, duration)
WHERE item."id" = details.id AND item."kind" = 'WORK';

INSERT INTO "PriceItem" (
    "id", "kind", "name", "slug", "description", "price", "category", "publicPartsPrice", "durationMinutes", "demoPrice"
) VALUES
    ('oil-change', 'WORK', 'Замена масла', 'zamena-masla', 'Сливаем старое масло, меняем масляный фильтр и проверяем уровень после заправки. Спецификацию и объём подбираем по автомобилю.', 1100, 'MAINTENANCE', 2400, 40, true),
    ('air-filter-replacement', 'WORK', 'Замена воздушного фильтра', 'zamena-vozdushnogo-filtra', 'Осматриваем корпус фильтра и меняем фильтрующий элемент по модели автомобиля.', 450, 'MAINTENANCE', 950, 20, true),
    ('spark-plug-replacement', 'WORK', 'Замена свечей зажигания', 'zamena-svechey-zazhiganiya', 'Меняем свечи на бензиновом двигателе. Количество свечей и доступ к ним зависят от двигателя.', 1200, 'MAINTENANCE', 2000, 50, true),
    ('chassis-diagnostics', 'WORK', 'Диагностика ходовой', 'diagnostika-hodovoy', 'Проверяем подвеску, ступичные узлы и рулевые тяги. По результатам осмотра перечисляем обнаруженные неисправности.', 1500, 'DIAGNOSTICS', 0, 30, true),
    ('brake-pad-replacement', 'WORK', 'Замена колодок', 'zamena-kolodok', 'Заменяем колодки на одной оси, осматриваем диски и проверяем тормоза. Детали подбираем по автомобилю.', 1800, 'REPAIR', 3000, 60, true)
ON CONFLICT DO NOTHING;

CREATE TABLE "BookingRequestedService" (
    "bookingId" INTEGER NOT NULL,
    "serviceId" TEXT NOT NULL,
    "position" INTEGER NOT NULL CHECK ("position" >= 0),
    "name" TEXT NOT NULL,
    "workPrice" DECIMAL(12,2) NOT NULL CHECK ("workPrice" >= 0),
    "partsPrice" DECIMAL(12,2) NOT NULL CHECK ("partsPrice" >= 0),
    "durationMinutes" INTEGER CHECK ("durationMinutes" > 0),
    CONSTRAINT "BookingRequestedService_pkey" PRIMARY KEY ("bookingId", "serviceId"),
    CONSTRAINT "BookingRequestedService_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BookingRequestedService_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "PriceItem"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX "BookingRequestedService_bookingId_position_key" ON "BookingRequestedService"("bookingId", "position");
CREATE INDEX "BookingRequestedService_serviceId_idx" ON "BookingRequestedService"("serviceId");

CREATE TABLE "BookingReview" (
    "bookingId" INTEGER NOT NULL,
    "rating" INTEGER NOT NULL CHECK ("rating" BETWEEN 1 AND 5),
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BookingReview_pkey" PRIMARY KEY ("bookingId"),
    CONSTRAINT "BookingReview_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

COMMIT;
