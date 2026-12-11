BEGIN;

CREATE TYPE "CustomerQuestionStatus" AS ENUM ('NEW', 'IN_PROGRESS', 'CLOSED');

CREATE TABLE "CustomerQuestion" (
    "id" SERIAL NOT NULL,
    "requestKey" TEXT,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "status" "CustomerQuestionStatus" NOT NULL DEFAULT 'NEW',
    "note" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CustomerQuestion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomerQuestion_requestKey_key" ON "CustomerQuestion"("requestKey");
CREATE INDEX "CustomerQuestion_status_id_idx" ON "CustomerQuestion"("status", "id");

COMMIT;
