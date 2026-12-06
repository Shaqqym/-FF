# ÜFF

ÜFF, Türkiye geneline yayılması planlanan bir yemek sipariş platformu. Açılış şehri **Isparta**.
Restoranlar teslimatı **kendi kuryeleriyle** yapar. Ödeme: lisanslı bir ödeme kuruluşunun
pazaryeri / bölünmüş ödeme ürünü (PayTR veya iyzico, henüz kesinleşmedi) + kapıda ödeme.

> Bu depo şu an bir **iskelet**: uygulamalar ayağa kalkıyor, gerçek iş mantığı henüz yok.

## Yapı

| Klasör | Ne | Teknoloji | Port |
| --- | --- | --- | --- |
| `apps/customer` | Müşteri mobil uygulaması | Expo (React Native) | Expo |
| `apps/courier` | Restoran kuryeleri için mobil uygulama | Expo (React Native) | Expo |
| `apps/restaurant-panel` | Restoran web paneli | Next.js | 3001 |
| `apps/admin-panel` | Yönetim (admin) web paneli | Next.js | 3002 |
| `apps/api` | Backend API + canlı sipariş (Socket.IO) | NestJS, Prisma, PostgreSQL/PostGIS | 3000 |
| `packages/shared` | Ortak tipler: sipariş durumları, ödeme yöntemleri, şehirler, para | TypeScript | |

Monorepo: pnpm workspaces + Turborepo.

## Kurulum

Gerekenler: Node.js 22+, pnpm 10, Docker (yerel veritabanı için).

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
pnpm db:up                      # PostgreSQL (PostGIS) + Redis
pnpm --filter @uff/api prisma:migrate   # ilk migration'ı oluşturur
pnpm dev                        # API + web panelleri birlikte başlatır
```

- API sağlık kontrolü: http://localhost:3000/health
- Restoran paneli: http://localhost:3001
- Yönetim paneli: http://localhost:3002

Mobil uygulamalar (telefonda Expo Go ile):

```bash
pnpm --filter @uff/customer start
pnpm --filter @uff/courier start
```

## Komutlar

```bash
pnpm build       # hepsini derler
pnpm typecheck   # tip kontrolü
pnpm lint
pnpm test
```

## Notlar

- Tutarlar her yerde **kuruş** cinsinden tam sayı (`Int`) tutulur. `formatTRY()` ile gösterilir.
- Veri modeli baştan çok şehirli (`City`, `District`). Konum/teslimat bölgesi için PostGIS kolonları sonraki adımda.
- Ödeme sağlayıcısı `apps/api/src/payments` altında ortak bir arayüzün arkasında; `PAYMENT_PROVIDER` ortam değişkeniyle seçilir.
- 1 Nisan 2026'dan beri platformlar restorana ödeme işlem bedeli gibi temel hizmetler için ayrı ücret yansıtamıyor; kart komisyonu platform komisyonunun içinde kalmalı.
