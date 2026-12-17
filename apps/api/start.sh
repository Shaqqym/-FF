#!/bin/sh
# Sunucuda API açılmadan önce veritabanını günceller.
set -e
echo "Veritabanı güncelleniyor (prisma migrate deploy)..."
npx prisma migrate deploy
if [ "$SEED_SAMPLE_DATA" = "true" ]; then
  echo "Örnek restoranlar yükleniyor (SEED_SAMPLE_DATA=true)..."
  npx prisma db seed
fi
if [ -n "$REVIEW_ACCOUNT_PASSWORD" ]; then
  echo "App Store inceleme hesabı ve test restoranı hazırlanıyor (REVIEW_ACCOUNT_PASSWORD)..."
  npx tsx prisma/review-account.ts || echo "Uyarı: inceleme hesabı kurulamadı, API yine açılıyor."
fi
exec node dist/main
