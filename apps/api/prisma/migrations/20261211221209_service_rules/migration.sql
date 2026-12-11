-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "courierName" TEXT,
ADD COLUMN     "courierPhone" TEXT,
ADD COLUMN     "deliveryArea" TEXT;

-- AlterTable
ALTER TABLE "Restaurant" ADD COLUMN     "autoOpenClose" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "couriers" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "deliveryAreas" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "openingHours" JSONB,
ADD COLUMN     "scheduleOpen" BOOLEAN;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "kvkkAcceptedAt" TIMESTAMP(3),
ADD COLUMN     "kvkkVersion" TEXT;

-- CreateTable
CREATE TABLE "CustomerBlock" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "customerPhone" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerBlock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CustomerBlock_restaurantId_customerId_key" ON "CustomerBlock"("restaurantId", "customerId");

-- AddForeignKey
ALTER TABLE "CustomerBlock" ADD CONSTRAINT "CustomerBlock_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerBlock" ADD CONSTRAINT "CustomerBlock_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
