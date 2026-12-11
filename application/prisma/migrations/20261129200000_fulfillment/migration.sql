ALTER TYPE "BookingStage" ADD VALUE 'READY';
ALTER TYPE "BookingStage" ADD VALUE 'PAID';
ALTER TYPE "BookingStage" ADD VALUE 'CLOSED';
CREATE TYPE "PartOrderStage" AS ENUM ('CREATED', 'SENT', 'RECEIVED');
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'CARD');

CREATE TABLE "Supplier" (
    "id" SERIAL PRIMARY KEY,
    "name" TEXT NOT NULL UNIQUE,
    "contact" TEXT
);
CREATE TABLE "PartOrder" (
    "id" SERIAL PRIMARY KEY,
    "bookingId" INTEGER NOT NULL REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "supplierId" INTEGER NOT NULL REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "stage" "PartOrderStage" NOT NULL DEFAULT 'CREATED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3)
);
ALTER TABLE "EstimateItem" ADD COLUMN "partOrderId" INTEGER REFERENCES "PartOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "EstimateItem_partOrderId_idx" ON "EstimateItem"("partOrderId");
CREATE INDEX "PartOrder_bookingId_id_idx" ON "PartOrder"("bookingId", "id");
CREATE TABLE "Payment" (
    "bookingId" INTEGER PRIMARY KEY REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "amount" BIGINT NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
