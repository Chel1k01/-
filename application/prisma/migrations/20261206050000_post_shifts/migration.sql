BEGIN;

ALTER TABLE "ServicePost" ADD COLUMN "profile" TEXT NOT NULL DEFAULT '';
UPDATE "ServicePost" SET "profile" = 'ТО и диагностика' WHERE "id" = 'Пост 1';
UPDATE "ServicePost" SET "profile" = 'Ремонт и ходовая часть' WHERE "id" = 'Пост 2';

CREATE TABLE "PostOperatingWeek" (
    "postId" TEXT NOT NULL,
    "effectiveFrom" TEXT NOT NULL,
    "week" JSONB,
    CONSTRAINT "PostOperatingWeek_pkey" PRIMARY KEY ("postId", "effectiveFrom"),
    CONSTRAINT "PostOperatingWeek_postId_fkey" FOREIGN KEY ("postId") REFERENCES "ServicePost"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PostOperatingWeek_week_check" CHECK ("week" IS NULL OR (jsonb_typeof("week") = 'array' AND jsonb_array_length("week") = 7))
);

CREATE TABLE "ServicePostMechanic" (
    "postId" TEXT NOT NULL,
    "mechanicId" INTEGER NOT NULL,
    CONSTRAINT "ServicePostMechanic_pkey" PRIMARY KEY ("postId", "mechanicId"),
    CONSTRAINT "ServicePostMechanic_postId_fkey" FOREIGN KEY ("postId") REFERENCES "ServicePost"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ServicePostMechanic_mechanicId_fkey" FOREIGN KEY ("mechanicId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ServicePostMechanic_mechanicId_idx" ON "ServicePostMechanic"("mechanicId");

COMMIT;
