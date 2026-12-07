# ÜFF

ÜFF, Türkiye geneline yayılması planlanan bir yemek sipariş platformu. Açılış şehri **Isparta**.
Restoranlar teslimatı **kendi kuryeleriyle** yapar. Ödeme: lisanslı bir ödeme kuruluşunun
pazaryeri / bölünmüş ödeme ürünü (PayTR veya iyzico, henüz kesinleşmedi) + kapıda ödeme.

> **Durum:** Temel sipariş akışı çalışıyor: müşteri uygulamasında restoran ve menüye göz atma,
> sepet, kapıda ödemeyle sipariş ve canlı takip; restoran panelinde siparişin anında düşmesi ve
> durumunun ilerletilmesi; restoranın kendi kaydı ve şifreyle girişi. Müşteri girişi, online ödeme ve
> kurye uygulaması henüz yok.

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

## Sunucuya yayın

API, veritabanı ve restoran paneli Railway üzerinde yayınlanır. Adım adım rehber: [docs/YAYIN.md](docs/YAYIN.md).

## Sipariş akışı

1. Müşteri uygulaması restoranları listeler (`GET /api/restaurants?city=isparta`), menüyü açar
   (`GET /api/restaurants/:id`), sepeti doldurur ve sipariş verir (`POST /api/orders`).
   Fiyatlar her zaman sunucuda, güncel menüden hesaplanır.
2. Restoran paneli (`http://localhost:3001`) restoranın odasına Socket.IO ile bağlıdır; yeni
   sipariş sesli uyarıyla anında düşer (`order:created`).
3. Restoran siparişi ilerletir (`PATCH /api/orders/:id/status`):
   Onay bekliyor → (Onayla) Hazırlanıyor → Yolda → Teslim edildi (ya da Reddet / İptal).
   Teslim edilen sipariş "geçmiş siparişler"e geçer ve kazanca yazılır (`deliveredAt`).
   Geçerli adımlar `@uff/shared` içindeki `RESTAURANT_STATUS_TRANSITIONS` ile belirlenir.
4. Müşteri sipariş takip ekranında durumu canlı görür (`order:status-changed`).

Şimdilik geçici olanlar: müşteri telefon numarasıyla tanınır (SMS doğrulama sonraki adım),
online kartla ödeme kapalıdır.

## Restoran kaydı ve girişi

Restoranlar panelde (`http://localhost:3001`) **Restoranını kaydet** ile kendi hesabını açar:
yetkili bilgileri, restoran bilgileri ve **komisyon oranı + sözleşme şartları** (onay kutusu
işaretlenmeden kayıt olmaz). Kayıt biter bitmez restoran müşteri uygulamasında listelenir
(kapalı olarak); menüsünü ekleyip "Siparişe aç" deyince sipariş almaya başlar. Admin onayı
şimdilik yok.

- Giriş: e-posta ya da cep telefonu + şifre. Oturum 30 gün açık kalır.
- Komisyon oranı: `apps/api/.env` içinde `RESTAURANT_COMMISSION_PERCENT` (varsayılan 10).
  Sözleşme metni: `apps/api/src/auth/restaurant-terms.ts` (**şu an taslak metin**). Metni
  değiştirince `TERMS_VERSION`'ı da değiştirin; her restoranın kabul ettiği sürüm ve oran saklanır.
- Örnek restoranların deneme hesapları (seed ile açılır): `<restoran-slug>@ornek.uff` / `ornek1234`,
  ör. `gul-kebap-salonu@ornek.uff`.
- API: `GET /api/auth/restaurant/terms`, `POST /api/auth/restaurant/signup`,
  `POST /api/auth/restaurant/login`, `GET /api/auth/restaurant/me`, `POST /api/auth/restaurant/logout`.
  Panel uçları (sipariş listeleri, durum değiştirme, kazanç, menü, ayarlar) `Authorization: Bearer <token>`
  ister ve restoran yalnızca kendi verisine erişir. Canlı sipariş odasına `join:restaurant` ile
  `{ token }` gönderilerek katılınır.

## Restoran paneli (ÜFF'LETEN)

`http://localhost:3001` · Sayfalar:

| Sayfa | Ne yapar | API |
| --- | --- | --- |
| Canlı siparişler (`/`) | Onay bekliyor / Hazırlanıyor / Yolda sütunları, sesli uyarı, bugünün kapanan siparişleri | `GET /api/restaurants/:id/orders?scope=active` |
| Geçmiş siparişler (`/gecmis`) | Gün gün kapanan siparişler | `GET /api/restaurants/:id/orders?scope=history&date=YYYY-MM-DD` |
| Kazançlar (`/kazanc`) | Günlük / haftalık / aylık kazanç, grafik, ödeme yöntemi dağılımı | `GET /api/restaurants/:id/earnings?period=day\|week\|month&date=` |
| Menü (`/menu`) | Kategori ve ürün ekle/düzenle/sil, "tükendi" işaretle | `GET /api/restaurants/:id/menu`, `POST …/menu/categories`, `POST …/menu/items`, `PATCH/DELETE /api/menu/categories/:id`, `PATCH/DELETE /api/menu/items/:id` |
| Ayarlar (`/ayarlar`) | Ad, adres, telefon, teslimat süresi/ücreti, minimum tutar, açık/kapalı | `PATCH /api/restaurants/:id` |

Her siparişe tıklayınca içerik ve teslimat adresi fiş görünümünde açılır; "Fiş yazdır" 80 mm
termal yazıcıya uygun fiş basar. Günler ve haftalar Türkiye saatine göre hesaplanır (hafta
pazartesi başlar). Silinen menü ürünleri geçmiş siparişlerde göründüğü için arşivlenir.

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
