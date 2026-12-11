CREATE TYPE "NotificationKind" AS ENUM ('STATUS', 'ASSIGNMENT', 'UNASSIGNED', 'CHAT', 'REMINDER_DAY', 'REMINDER_HOURS');

CREATE TABLE "ChatMessage" (
    "id" SERIAL PRIMARY KEY,
    "bookingId" INTEGER NOT NULL REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "senderId" INTEGER NOT NULL REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "senderRole" "Role" NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "ChatPhoto" (
    "id" SERIAL PRIMARY KEY,
    "messageId" INTEGER NOT NULL REFERENCES "ChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "mime" TEXT NOT NULL,
    "content" BYTEA NOT NULL
);

CREATE TABLE "Notification" (
    "id" SERIAL PRIMARY KEY,
    "recipientId" INTEGER NOT NULL REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "bookingId" INTEGER NOT NULL REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "kind" "NotificationKind" NOT NULL,
    "stage" "BookingStage",
    "messageId" INTEGER REFERENCES "ChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "dedupeKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3)
);

CREATE INDEX "ChatMessage_bookingId_id_idx" ON "ChatMessage"("bookingId", "id");
CREATE INDEX "ChatPhoto_messageId_idx" ON "ChatPhoto"("messageId");
CREATE UNIQUE INDEX "Notification_recipientId_dedupeKey_key" ON "Notification"("recipientId", "dedupeKey");
CREATE INDEX "Notification_recipientId_readAt_id_idx" ON "Notification"("recipientId", "readAt", "id");
CREATE INDEX "Notification_bookingId_idx" ON "Notification"("bookingId");
CREATE INDEX "Notification_messageId_idx" ON "Notification"("messageId");

-- Booking status and assignment updates can originate in several workflows.
-- Recording them here keeps notifications in the same transaction as the change.
CREATE FUNCTION create_booking_notifications() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    event_time TIMESTAMP(3) := timezone('UTC', NOW());
BEGIN
    IF NEW."accountId" IS NOT NULL AND
        (NEW."stage" IS DISTINCT FROM OLD."stage" OR NEW."cancelledAt" IS DISTINCT FROM OLD."cancelledAt") THEN
        INSERT INTO "Notification" ("recipientId", "bookingId", "kind", "stage", "createdAt")
        VALUES (NEW."accountId", NEW."id", 'STATUS',
            CASE WHEN NEW."cancelledAt" IS NULL THEN NEW."stage" END, event_time);
    END IF;

    IF OLD."mechanicId" IS NOT NULL AND
        (OLD."mechanicId" IS DISTINCT FROM NEW."mechanicId" OR
         (OLD."cancelledAt" IS NULL AND NEW."cancelledAt" IS NOT NULL)) THEN
        INSERT INTO "Notification" ("recipientId", "bookingId", "kind", "createdAt")
        VALUES (OLD."mechanicId", NEW."id", 'UNASSIGNED', event_time);
    END IF;

    IF NEW."mechanicId" IS NOT NULL AND NEW."cancelledAt" IS NULL AND
        (NEW."mechanicId" IS DISTINCT FROM OLD."mechanicId" OR NEW."post" IS DISTINCT FROM OLD."post") THEN
        INSERT INTO "Notification" ("recipientId", "bookingId", "kind", "createdAt")
        VALUES (NEW."mechanicId", NEW."id", 'ASSIGNMENT', event_time);
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER booking_notifications
AFTER UPDATE OF "stage", "cancelledAt", "mechanicId", "post" ON "Booking"
FOR EACH ROW EXECUTE FUNCTION create_booking_notifications();
