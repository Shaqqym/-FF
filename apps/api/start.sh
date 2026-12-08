#!/bin/sh
# Sunucuda API açılmadan önce veritabanını günceller.
set -e
# Teşhis: şifreyi göstermeden veritabanı adresinin geldiğini yazar.
echo "DATABASE_URL uzunluğu: ${#DATABASE_URL}, sunucu: $(echo "$DATABASE_URL" | sed -E 's#^[^@]*@([^/:]*).*#\1#')"
if [ -z "$DATABASE_URL" ]; then
  echo "HATA: DATABASE_URL boş. Railway'de api > Variables'a Postgres'in DATABASE_URL'ini referans olarak ekleyin."
  exit 1
fi
echo "Veritabanı güncelleniyor (prisma migrate deploy)..."
npx prisma migrate deploy
if [ "$SEED_SAMPLE_DATA" = "true" ]; then
  echo "Örnek restoranlar yükleniyor (SEED_SAMPLE_DATA=true)..."
  npx prisma db seed
fi
exec node dist/main
