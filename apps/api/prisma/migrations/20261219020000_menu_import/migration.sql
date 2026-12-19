-- CreateTable
CREATE TABLE "MenuImport" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "mode" TEXT NOT NULL,
    "consentBy" TEXT NOT NULL,
    "consentMethod" TEXT NOT NULL,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "consentNote" TEXT,
    "categoryCount" INTEGER NOT NULL DEFAULT 0,
    "itemCount" INTEGER NOT NULL DEFAULT 0,
    "skippedCount" INTEGER NOT NULL DEFAULT 0,
    "imageStatus" TEXT NOT NULL DEFAULT 'none',
    "imageCount" INTEGER NOT NULL DEFAULT 0,
    "imageFailed" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MenuImport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MenuImport_restaurantId_idx" ON "MenuImport"("restaurantId");

-- AddForeignKey
ALTER TABLE "MenuImport" ADD CONSTRAINT "MenuImport_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
