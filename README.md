# ÜFF

ÜFF, Türkiye geneline yayılması planlanan bir yemek sipariş platformu. Açılış şehri **Isparta**.
Restoranlar teslimatı **kendi kuryeleriyle** yapar. Ödeme: lisanslı bir ödeme kuruluşunun
pazaryeri / bölünmüş ödeme ürünü (PayTR veya iyzico, henüz kesinleşmedi) + kapıda ödeme.

> **Durum:** Temel sipariş akışı çalışıyor: müşteri uygulamasında restoran ve menüye göz atma,
> sepet, kapıda ödemeyle sipariş ve canlı takip; restoran panelinde siparişin anında düşmesi ve
> durumunun ilerletilmesi. Giriş (kimlik doğrulama), online ödeme ve kurye uygulaması henüz yok.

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
pnpm --filter @uff/api db:deploy  # veritabanı tablolarını oluşturur
pnpm --filter @uff/api db:seed    # Isparta + örnek (hayali) restoranlar ve menüler
pnpm dev                        # API + web panelleri birlikte başlatır
```

- API sağlık kontrolü: http://localhost:3000/health
- Restoran paneli: http://localhost:3001
- Yönetim paneli: http://localhost:3002

Mobil uygulamalar (telefonda Expo Go ile):

```bash
# Telefon API'ye bilgisayarın yerel IP'siyle ulaşır
EXPO_PUBLIC_API_URL=http://192.168.1.20:3000 pnpm --filter @uff/customer start
pnpm --filter @uff/courier start
```

Müşteri uygulamasını tarayıcıda denemek için: `pnpm --filter @uff/customer web`.

## Sipariş akışı

1. Müşteri uygulaması restoranları listeler (`GET /api/restaurants?city=isparta`), menüyü açar
   (`GET /api/restaurants/:id`), sepeti doldurur ve sipariş verir (`POST /api/orders`).
   Fiyatlar her zaman sunucuda, güncel menüden hesaplanır.
2. Restoran paneli (`http://localhost:3001`) restoranın odasına Socket.IO ile bağlıdır; yeni
   sipariş sesli uyarıyla anında düşer (`order:created`).
3. Restoran siparişi ilerletir (`PATCH /api/orders/:id/status`):
   Onay bekliyor → Onaylandı → Hazırlanıyor → Yolda → Teslim edildi (ya da Reddet / İptal).
   Geçerli adımlar `@uff/shared` içindeki `RESTAURANT_STATUS_TRANSITIONS` ile belirlenir.
4. Müşteri sipariş takip ekranında durumu canlı görür (`order:status-changed`).

Şimdilik geçici olanlar: müşteri telefon numarasıyla tanınır (SMS doğrulama sonraki adım),
restoran paneli giriş yerine restoran seçtirir, online kartla ödeme kapalıdır.

## Komutlar

```bash
pnpm build       # hepsini derler
pnpm typecheck   # tip kontrolü
pnpm lint
pnpm test
pnpm --filter @uff/api test:e2e   # veritabanı gerekir (yoksa atlanır)
```

## Notlar

- Tutarlar her yerde **kuruş** cinsinden tam sayı (`Int`) tutulur. `formatTRY()` ile gösterilir.
- Veri modeli baştan çok şehirli (`City`, `District`). Konum/teslimat bölgesi için PostGIS kolonları sonraki adımda.
- Ödeme sağlayıcısı `apps/api/src/payments` altında ortak bir arayüzün arkasında; `PAYMENT_PROVIDER` ortam değişkeniyle seçilir.
- 1 Nisan 2026'dan beri platformlar restorana ödeme işlem bedeli gibi temel hizmetler için ayrı ücret yansıtamıyor; kart komisyonu platform komisyonunun içinde kalmalı.
