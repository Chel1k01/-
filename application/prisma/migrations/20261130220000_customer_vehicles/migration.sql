CREATE TYPE "BookingChannel" AS ENUM ('ONLINE', 'PHONE', 'MESSENGER', 'IN_PERSON');

CREATE TABLE "Customer" (
    "id" SERIAL PRIMARY KEY,
    "accountId" INTEGER UNIQUE REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "name" TEXT NOT NULL,
    "phone" TEXT
);
CREATE TABLE "Vehicle" (
    "id" SERIAL PRIMARY KEY,
    "customerId" INTEGER NOT NULL REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "make" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "plate" TEXT,
    "vin" TEXT,
    "mileage" INTEGER
);
CREATE UNIQUE INDEX "Vehicle_customerId_vin_key" ON "Vehicle"("customerId", "vin");
CREATE UNIQUE INDEX "Vehicle_customerId_plate_key" ON "Vehicle"("customerId", "plate");

ALTER TABLE "Booking"
    ADD COLUMN "customerId" INTEGER REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    ADD COLUMN "vehicleId" INTEGER REFERENCES "Vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    ADD COLUMN "channel" "BookingChannel" NOT NULL DEFAULT 'ONLINE',
    ADD COLUMN "createdById" INTEGER REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Booking_customerId_idx" ON "Booking"("customerId");
CREATE INDEX "Booking_vehicleId_day_idx" ON "Booking"("vehicleId", "day");

INSERT INTO "Customer" ("accountId", "name")
SELECT "id", "name" FROM "Account" WHERE "role" = 'CLIENT';

UPDATE "Booking" AS b SET "customerId" = c."id"
FROM "Customer" AS c WHERE c."accountId" = b."accountId";
