ALTER TYPE "BookingStage" ADD VALUE 'APPROVAL';
ALTER TYPE "BookingStage" ADD VALUE 'ESTIMATE_REJECTED';
ALTER TYPE "BookingStage" ADD VALUE 'WAITING_PARTS';
ALTER TYPE "BookingStage" ADD VALUE 'IN_WORK';
ALTER TABLE "Booking" ADD COLUMN "diagnosis" TEXT;
CREATE TYPE "EstimateItemKind" AS ENUM ('WORK', 'PART');
CREATE TABLE "DiagnosticPhoto" (
    "id" SERIAL PRIMARY KEY,
    "bookingId" INTEGER NOT NULL REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "mime" TEXT NOT NULL,
    "content" BYTEA NOT NULL
);
CREATE TABLE "Estimate" (
    "id" SERIAL PRIMARY KEY,
    "bookingId" INTEGER NOT NULL REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "authorId" INTEGER NOT NULL REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "additional" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3)
);
CREATE TABLE "EstimateItem" (
    "id" SERIAL PRIMARY KEY,
    "estimateId" INTEGER NOT NULL REFERENCES "Estimate"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "kind" "EstimateItemKind" NOT NULL,
    "title" TEXT NOT NULL,
    "unitPrice" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "approved" BOOLEAN,
    "decidedAt" TIMESTAMP(3),
    "decidedById" INTEGER REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "DiagnosticPhoto_bookingId_idx" ON "DiagnosticPhoto"("bookingId");
CREATE INDEX "Estimate_bookingId_id_idx" ON "Estimate"("bookingId", "id");
CREATE INDEX "EstimateItem_estimateId_id_idx" ON "EstimateItem"("estimateId", "id");
