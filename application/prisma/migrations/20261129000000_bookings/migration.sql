CREATE TABLE "Booking" (
    "id" SERIAL NOT NULL,
    "owner" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "customer" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "car" TEXT NOT NULL,
    "comment" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "time" TEXT NOT NULL,
    "reserved" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Booking_reserved_key" ON "Booking"("reserved");
CREATE INDEX "Booking_owner_id_idx" ON "Booking"("owner", "id");
CREATE INDEX "Booking_day_idx" ON "Booking"("day");
