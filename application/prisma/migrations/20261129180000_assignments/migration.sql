CREATE TYPE "BookingStage" AS ENUM ('NEW', 'CONFIRMED', 'ASSIGNED', 'DIAGNOSIS');
ALTER TABLE "Account" ADD COLUMN "lastOtpStep" BIGINT;
ALTER TABLE "Booking"
    ADD COLUMN "stage" "BookingStage" NOT NULL DEFAULT 'NEW',
    ADD COLUMN "mechanicId" INTEGER REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    ADD COLUMN "post" TEXT;
CREATE INDEX "Booking_mechanicId_id_idx" ON "Booking"("mechanicId", "id");
