BEGIN;

CREATE TYPE "ServiceReviewStatus" AS ENUM ('PENDING', 'PUBLISHED', 'HIDDEN');

CREATE TABLE "ServiceReview" (
    "id" SERIAL NOT NULL,
    "authorId" INTEGER NOT NULL,
    "authorName" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "serviceName" TEXT NOT NULL,
    "rating" INTEGER NOT NULL CHECK ("rating" BETWEEN 1 AND 5),
    "text" TEXT NOT NULL,
    "photoMime" TEXT,
    "photo" BYTEA,
    "status" "ServiceReviewStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ServiceReview_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ServiceReview_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ServiceReview_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "PriceItem"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ServiceReview_photo_pair" CHECK (("photoMime" IS NULL) = ("photo" IS NULL))
);

CREATE INDEX "ServiceReview_status_id_idx" ON "ServiceReview"("status", "id");
CREATE INDEX "ServiceReview_authorId_idx" ON "ServiceReview"("authorId");
CREATE INDEX "ServiceReview_serviceId_idx" ON "ServiceReview"("serviceId");

COMMIT;
