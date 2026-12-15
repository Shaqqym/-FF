-- AlterTable
ALTER TABLE "AuthSession" ADD COLUMN     "restaurantId" TEXT;

-- AlterTable
ALTER TABLE "Restaurant" ADD COLUMN     "ownerId" TEXT;

-- CreateIndex
CREATE INDEX "Restaurant_ownerId_idx" ON "Restaurant"("ownerId");

-- AddForeignKey
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Restaurant" ADD CONSTRAINT "Restaurant_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Mevcut restoran sahiplerini kendi restoranlarının sahibi yap
UPDATE "Restaurant" r
SET "ownerId" = u."id"
FROM "User" u
WHERE u."restaurantId" = r."id"
  AND u."role" = 'RESTAURANT_OWNER'
  AND r."ownerId" IS NULL;
