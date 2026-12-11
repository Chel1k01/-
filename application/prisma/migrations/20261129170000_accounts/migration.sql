CREATE TYPE "Role" AS ENUM ('CLIENT', 'RECEPTIONIST', 'MECHANIC', 'ADMIN');
CREATE TABLE "Account" (
    "id" SERIAL PRIMARY KEY,
    "email" TEXT NOT NULL UNIQUE,
    "name" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'CLIENT',
    "failed" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "consentAt" TIMESTAMP(3)
);
CREATE TABLE "Session" (
    "token" TEXT PRIMARY KEY,
    "accountId" INTEGER NOT NULL REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "expiresAt" TIMESTAMP(3) NOT NULL
);
ALTER TABLE "Booking" ADD COLUMN "accountId" INTEGER REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Booking_accountId_id_idx" ON "Booking"("accountId", "id");
CREATE INDEX "Session_accountId_idx" ON "Session"("accountId");
