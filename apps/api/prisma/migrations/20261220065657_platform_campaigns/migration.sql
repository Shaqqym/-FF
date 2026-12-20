-- CreateEnum
CREATE TYPE "PlatformCampaignKind" AS ENUM ('DISCOUNT', 'CASHBACK');

-- AlterEnum
ALTER TYPE "PointReason" ADD VALUE 'CAMPAIGN_CASHBACK';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "platformCampaignId" TEXT,
ADD COLUMN     "platformCampaignTitle" TEXT,
ADD COLUMN     "platformCashback" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "platformCashbackAt" TIMESTAMP(3),
ADD COLUMN     "platformDiscount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "PlatformCampaign" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "kind" "PlatformCampaignKind" NOT NULL,
    "type" "CampaignType" NOT NULL,
    "value" INTEGER NOT NULL,
    "maxAmount" INTEGER,
    "minOrderAmount" INTEGER NOT NULL DEFAULT 0,
    "code" TEXT,
    "firstOrderOnly" BOOLEAN NOT NULL DEFAULT false,
    "perCustomerLimit" INTEGER DEFAULT 1,
    "restaurantIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlatformCampaign_code_key" ON "PlatformCampaign"("code");

-- CreateIndex
CREATE INDEX "Order_platformCampaignId_idx" ON "Order"("platformCampaignId");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_platformCampaignId_fkey" FOREIGN KEY ("platformCampaignId") REFERENCES "PlatformCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;
