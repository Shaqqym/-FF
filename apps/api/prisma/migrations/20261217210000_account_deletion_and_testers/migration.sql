-- AlterTable
ALTER TABLE "Restaurant" ADD COLUMN     "testOnly" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "isTester" BOOLEAN NOT NULL DEFAULT false;
