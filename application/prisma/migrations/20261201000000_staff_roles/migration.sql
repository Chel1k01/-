ALTER TABLE "Account"
    ADD COLUMN "roles" "Role"[],
    ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN "adminTotp" TEXT;
UPDATE "Account" SET "roles" = ARRAY["role"];
ALTER TABLE "Account"
    ALTER COLUMN "roles" SET NOT NULL,
    ADD CONSTRAINT "Account_default_role_assigned" CHECK ("role" = ANY("roles"));

ALTER TABLE "Session" ADD COLUMN "activeRole" "Role";
UPDATE "Session" AS s SET "activeRole" = a."role" FROM "Account" AS a WHERE s."accountId" = a."id";
ALTER TABLE "Session" ALTER COLUMN "activeRole" SET NOT NULL;
