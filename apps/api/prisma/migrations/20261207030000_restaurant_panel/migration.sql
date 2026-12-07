-- AlterTable
ALTER TABLE "Restaurant" ADD COLUMN     "phone" TEXT;

-- AlterTable
ALTER TABLE "MenuItem" ADD COLUMN     "archivedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "deliveredAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Order_restaurantId_createdAt_idx" ON "Order"("restaurantId", "createdAt");

-- CreateIndex
CREATE INDEX "Order_restaurantId_deliveredAt_idx" ON "Order"("restaurantId", "deliveredAt");


-- Daha önce teslim edilmiş siparişlerin teslim anı: son güncellenme zamanı
UPDATE "Order" SET "deliveredAt" = "updatedAt" WHERE "status" = 'DELIVERED' AND "deliveredAt" IS NULL;
