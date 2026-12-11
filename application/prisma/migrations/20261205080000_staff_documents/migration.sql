ALTER TABLE "Account"
    ADD COLUMN "passportSeries" VARCHAR(4),
    ADD COLUMN "passportNumber" VARCHAR(6),
    ADD COLUMN "contractNumber" VARCHAR(120),
    ADD COLUMN "contractStart" DATE,
    ADD COLUMN "contractEnd" DATE,
    ADD CONSTRAINT "Account_passportSeries_check" CHECK ("passportSeries" IS NULL OR "passportSeries" ~ '^[0-9]{4}$'),
    ADD CONSTRAINT "Account_passportNumber_check" CHECK ("passportNumber" IS NULL OR "passportNumber" ~ '^[0-9]{6}$'),
    ADD CONSTRAINT "Account_contractDates_check" CHECK ("contractEnd" IS NULL OR "contractStart" IS NULL OR "contractEnd" >= "contractStart");
