BEGIN;

ALTER TABLE "Supplier" ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "ServicePost" (
    "id" TEXT PRIMARY KEY,
    "name" TEXT NOT NULL UNIQUE,
    "active" BOOLEAN NOT NULL DEFAULT true
);

INSERT INTO "ServicePost" ("id", "name") VALUES ('Пост 1', 'Пост 1'), ('Пост 2', 'Пост 2');
INSERT INTO "ServicePost" ("id", "name")
SELECT DISTINCT "post", "post" FROM "Booking" WHERE "post" IS NOT NULL
ON CONFLICT ("id") DO NOTHING;

ALTER TABLE "Booking" ADD CONSTRAINT "Booking_post_fkey"
    FOREIGN KEY ("post") REFERENCES "ServicePost"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE TABLE "PostAvailability" (
    "postId" TEXT NOT NULL REFERENCES "ServicePost"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    "effectiveFrom" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL,
    PRIMARY KEY ("postId", "effectiveFrom")
);

INSERT INTO "PostAvailability" ("postId", "effectiveFrom", "active")
SELECT "id", '0001-01-01', true FROM "ServicePost";

CREATE TABLE "WorkSchedule" (
    "effectiveFrom" TEXT PRIMARY KEY,
    "week" JSONB NOT NULL CHECK (jsonb_typeof("week") = 'array' AND jsonb_array_length("week") = 7)
);

INSERT INTO "WorkSchedule" ("effectiveFrom", "week")
VALUES ('0001-01-01', (SELECT jsonb_agg(jsonb_build_object('start', 10, 'end', 22)) FROM generate_series(1, 7)));

COMMIT;
