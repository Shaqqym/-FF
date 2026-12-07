#!/bin/sh
# Sunucuda API açılmadan önce veritabanını günceller.
set -e
echo "Veritabanı güncelleniyor (prisma migrate deploy)..."
npx prisma migrate deploy
if [ "$SEED_SAMPLE_DATA" = "true" ]; then
  echo "Örnek restoranlar yükleniyor (SEED_SAMPLE_DATA=true)..."
  npx prisma db seed
fi
exec node dist/main
