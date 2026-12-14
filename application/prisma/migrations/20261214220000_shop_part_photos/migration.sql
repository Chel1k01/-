CREATE TABLE "ShopPartPhoto" (
  "id" SERIAL PRIMARY KEY,
  "partId" INTEGER NOT NULL,
  "position" INTEGER NOT NULL CHECK ("position" >= 0),
  "url" TEXT NOT NULL,
  "sourceUrl" TEXT NOT NULL,
  "permission" TEXT NOT NULL,
  CONSTRAINT "ShopPartPhoto_partId_fkey" FOREIGN KEY ("partId")
    REFERENCES "ShopPart"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ShopPartPhoto_partId_url_key" ON "ShopPartPhoto" ("partId", "url");
CREATE UNIQUE INDEX "ShopPartPhoto_partId_position_key" ON "ShopPartPhoto" ("partId", "position");
