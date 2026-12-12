-- Yönetim paneli: restoranı askıya alma ve silme (soft delete)
ALTER TABLE "Restaurant" ADD COLUMN "suspendedAt" TIMESTAMP(3),
ADD COLUMN "suspendReason" TEXT,
ADD COLUMN "deletedAt" TIMESTAMP(3);
