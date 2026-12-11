ALTER TABLE "Booking" ADD COLUMN "scheduleVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TYPE "NotificationKind" ADD VALUE 'RESCHEDULED';
ALTER TABLE "Notification" ADD COLUMN "visitDay" TEXT, ADD COLUMN "visitTime" TEXT;
CREATE TABLE "BookingReschedule" (
    "id" SERIAL PRIMARY KEY,
    "bookingId" INTEGER NOT NULL REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "actorId" INTEGER REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "fromDay" TEXT NOT NULL,
    "fromTime" TEXT NOT NULL,
    "toDay" TEXT NOT NULL,
    "toTime" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "BookingReschedule_bookingId_id_idx" ON "BookingReschedule"("bookingId", "id");

UPDATE "Notification" AS n
SET "dedupeKey" = n."kind"::text || ':' || b."id" || ':0',
    "visitDay" = b."day", "visitTime" = b."time"
FROM "Booking" AS b
WHERE n."bookingId" = b."id" AND n."kind" IN ('REMINDER_DAY', 'REMINDER_HOURS');

CREATE FUNCTION retire_appointment_reminders() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."scheduleVersion" IS DISTINCT FROM OLD."scheduleVersion" OR
        (NEW."cancelledAt" IS NOT NULL AND OLD."cancelledAt" IS NULL) THEN
        UPDATE "Notification" SET "readAt" = timezone('UTC', NOW())
        WHERE "bookingId" = NEW."id" AND "readAt" IS NULL
          AND "kind" IN ('REMINDER_DAY', 'REMINDER_HOURS');
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER retire_appointment_reminders
AFTER UPDATE OF "scheduleVersion", "cancelledAt" ON "Booking"
FOR EACH ROW EXECUTE FUNCTION retire_appointment_reminders();
