-- Kazançlar sayfası için şifreyle açılan kısa süreli erişim
ALTER TABLE "AuthSession" ADD COLUMN "earningsUnlockedUntil" TIMESTAMP(3);

-- Sipariş anındaki komisyon oranı (yönetim oranı değiştirince geçmiş raporlar değişmesin)
ALTER TABLE "Order" ADD COLUMN "commissionBps" INTEGER;

-- Mevcut siparişlere restoranın bugünkü oranı yazılır (oranı olmayanlar varsayılanı kullanmaya devam eder)
UPDATE "Order" o
SET "commissionBps" = r."commissionBps"
FROM "Restaurant" r
WHERE o."restaurantId" = r."id" AND r."commissionBps" IS NOT NULL;
