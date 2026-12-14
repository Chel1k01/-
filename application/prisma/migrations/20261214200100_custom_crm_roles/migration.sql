CREATE TABLE "CrmCustomRole" (
  "id" SERIAL PRIMARY KEY,
  "name" VARCHAR(60) NOT NULL UNIQUE,
  "base" "Role" NOT NULL CHECK ("base" IN ('RECEPTIONIST', 'MECHANIC')),
  "sections" TEXT[] NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1
);
ALTER TABLE "Account" ADD COLUMN "crmCustomRoleId" INTEGER;
ALTER TABLE "Account" ADD CONSTRAINT "Account_crmCustomRoleId_fkey"
  FOREIGN KEY ("crmCustomRoleId") REFERENCES "CrmCustomRole"("id") ON DELETE SET NULL ON UPDATE CASCADE;
