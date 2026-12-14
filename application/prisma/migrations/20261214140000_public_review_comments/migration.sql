CREATE TABLE "PublicServiceReviewComment" (
  "id" SERIAL NOT NULL,
  "reviewId" INTEGER NOT NULL,
  "authorId" INTEGER NOT NULL,
  "authorName" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PublicServiceReviewComment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PublicServiceReviewComment_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "ServiceReview" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PublicServiceReviewComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Account" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "PublicServiceReviewComment_reviewId_id_idx" ON "PublicServiceReviewComment" ("reviewId", "id");
CREATE INDEX "PublicServiceReviewComment_authorId_idx" ON "PublicServiceReviewComment" ("authorId");
