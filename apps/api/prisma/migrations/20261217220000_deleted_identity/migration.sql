-- AlterTable
ALTER TABLE "User" ADD COLUMN "campaignsBlocked" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "DeletedIdentity" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeletedIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DeletedIdentity_kind_hash_key" ON "DeletedIdentity"("kind", "hash");
