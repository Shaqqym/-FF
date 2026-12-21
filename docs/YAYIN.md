# ÜFF'ü sunucuya yayınlama (Railway)

Bu rehber API'yi, veritabanını ve ÜFF'LETEN restoran panelini internette, bilgisayarınız
kapalıyken de çalışacak şekilde yayınlar. Müşteri uygulaması daha sonra bu sunucuya bağlanır.

Yayında 3 parça çalışır:

| Parça | Ne işe yarar | Railway'deki adı |
|---|---|---|
| PostgreSQL | Veritabanı | `Postgres` |
| API (NestJS) | Uygulamanın beyni | `api` |
| ÜFF'LETEN (Next.js) | Restoran paneli | `panel` |
| Müşteri web sitesi (Expo web) | Müşterilerin tarayıcıdan sipariş verdiği site | `web` |

API sürekli açık kalan bir sunucu ister (canlı sipariş bildirimleri WebSocket ile gelir) ve
veritabanı gerektirir; Vercel buna uygun değil, bu yüzden API ve veritabanı Railway'de.
Üç parça da Railway'de, tek yerden yönetilir. (İstenirse panel Vercel'e de konabilir, bkz. 5b.)

Redis şu an kodda kullanılmadığı için eklenmedi.

## Maliyet

- **Deneme (Trial):** Kart gerekmeden tek seferlik 5$ kredi verilir. Denemek için yeter.
- **Hobby:** Aylık 5$. İçinde 5$ kullanım hakkı var. API ve veritabanı az trafikte genelde bu sınırda kalır.
  Trafik artarsa ödeme kullanım kadar artar.

## Adım adım

### 1. Hesap açın
1. https://railway.com adresine girin.
2. **Login** → **Login with GitHub** ile, depo sahibinin (Shaqqym) GitHub hesabıyla girin.
3. Railway, GitHub'a erişim izni isterse **-FF** deposunu seçerek izin verin.

### 2. Projeyi ve API'yi oluşturun
1. **New Project** → **Deploy from GitHub repo** → **Shaqqym/-FF** deposunu seçin.
2. Açılan kutucuğa (servis) tıklayın. **Settings** sekmesinde en üstteki adı `api` yapın.
3. **Variables** sekmesi → **Raw Editor** butonuna basın ve aşağıdakini olduğu gibi yapıştırıp **Update Variables** deyin:

```
RAILWAY_DOCKERFILE_PATH=apps/api/Dockerfile
DATABASE_URL=${{Postgres.DATABASE_URL}}
SEED_SAMPLE_DATA=true
RESTAURANT_COMMISSION_PERCENT=10
```

### 3. Veritabanını ekleyin
1. Proje ekranında sağ üstteki **+ Create** (veya **Create**) → **Database** → **Add PostgreSQL**.
2. Oluşan kutucuğun adı `Postgres` olmalı (Railway böyle adlandırır; değiştirmeyin).

### 4. API'ye internet adresi verin
1. `api` kutucuğu → **Settings** → **Networking** → **Generate Domain**.
2. Port sorulursa `3000` yazın.
3. Size `https://api-xxxx.up.railway.app` gibi bir adres verilir. Tarayıcıda sonuna `/health` ekleyip açın.
   `"database":"up"` görüyorsanız API ve veritabanı çalışıyor demektir.

### 5. Restoran panelini ekleyin
1. Proje ekranında **+ Create** → **GitHub Repo** → yine **Shaqqym/-FF**.
2. Yeni kutucuğun adını **Settings**'ten `panel` yapın.
3. **Variables** → **Raw Editor** → yapıştırın:

```
RAILWAY_DOCKERFILE_PATH=apps/restaurant-panel/Dockerfile
NEXT_PUBLIC_API_URL=https://${{api.RAILWAY_PUBLIC_DOMAIN}}
```

4. **Settings** → **Networking** → **Generate Domain**, port sorulursa `3001`.
5. Verilen adresi açın: ÜFF'LETEN giriş ekranı gelmeli.
   Örnek restoran girişi: `<restoran-slug>@ornek.uff` / `ornek1234`.

### 5c. Yönetim panelini (admin) ekleyin
Tüm restoranların sipariş, ciro, online/kapıda ödeme, ÜFF komisyonu ve
performansını gösteren panel. Restoran panelinden ayrı bir servistir.

1. Önce **api** servisine **Variables** → **New Variable** ile şifreyi ekleyin
   (en az 12 karakter, kimseyle paylaşmayın):

```
ADMIN_PASSWORD=buraya-guclu-bir-sifre-yazin
```

   Şifre girilmezse yönetim paneli kapalı kalır (giriş yapılamaz).
2. Proje ekranında **+ Create** → **GitHub Repo** → **Shaqqym/-FF**.
3. Yeni kutucuğun adını **Settings**'ten `admin` yapın.
4. **Variables** → **Raw Editor** → yapıştırın:

```
RAILWAY_DOCKERFILE_PATH=apps/admin-panel/Dockerfile
NEXT_PUBLIC_API_URL=https://${{api.RAILWAY_PUBLIC_DOMAIN}}
```

5. **Settings** → **Networking** → **Generate Domain**, port sorulursa `3002`.
6. Verilen adresi açın, 1. adımdaki şifreyle girin.

Şifreyi değiştirmek için api'deki `ADMIN_PASSWORD`'ü değiştirin; açık
oturumların hepsi kapanır. Oturum 12 saat sürer; aynı yerden 5 hatalı
denemeden sonra giriş 15 dakika kilitlenir.

### 5d. Müşteri web sitesini ekleyin (www)
Müşteri uygulamasının web sürümü: restoranlar, menüler, fiyatlar, sepet ve sipariş,
mobil uygulamayla aynı API ve aynı hesaplarla. Altında yasal sayfalar vardır
(ödeme kuruluşu başvurusu, ör. iyzico, bunları ister):

| Sayfa | Adres |
|---|---|
| Hakkımızda | `/hakkimizda` |
| İletişim | `/iletisim` |
| Mesafeli Satış Sözleşmesi | `/mesafeli-satis-sozlesmesi` |
| Teslimat ve İade Şartları | `/iptal-ve-iade` (ve `/teslimat-ve-iade`) |
| Gizlilik Sözleşmesi | `/gizlilik-sozlesmesi` (eski `/gizlilik-ve-kvkk` buraya gider) |
| KVKK Aydınlatma Metni | `/kvkk-aydinlatma-metni` |

1. Proje ekranında **+ Create** → **GitHub Repo** → **Shaqqym/-FF**.
2. Yeni kutucuğun adını **Settings**'ten `web` yapın.
3. **Variables** → **Raw Editor** → yapıştırın:

```
RAILWAY_DOCKERFILE_PATH=apps/customer/Dockerfile
EXPO_PUBLIC_API_URL=https://${{api.RAILWAY_PUBLIC_DOMAIN}}
SITE_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}
```

4. **Settings** → **Networking** → **Generate Domain**, port sorulursa `8080`.
5. Verilen adresi açın: restoran listesi gelmeli. En alttaki bağlantılardan yasal sayfaları açın.

**Yasal metinler taslaktır.** Şirket unvanı, adres, vergi no, telefon ve e-posta
`packages/shared/src/legal.ts` dosyasındaki `COMPANY_INFO` içinde köşeli parantezli
yerlere yazılır (tek yer; tüm sayfalar oradan alır). Yayından önce bir avukata
kontrol ettirin.

#### Kendi alan adınızı bağlamak (uffle.com.tr, Hostinger)
Plan: ana adres müşteri web sitesi, alt adresler paneller ve API.

| Adres | Railway servisi | Port |
|---|---|---|
| `uffle.com.tr` | `web` | 8080 |
| `panel.uffle.com.tr` | `@uff/restaurant-panel` | 8080 |
| `admin.uffle.com.tr` | `admin` | 8080 |
| `api.uffle.com.tr` | `api` | 8080 |

1. Railway'de her servis için **Settings** → **Networking** → **+ Custom Domain**
   → tablodaki adresi yazın (port sorulursa mevcut Railway adresindekiyle aynısı, genelde 8080). Railway iki kayıt gösterir: bir **CNAME**
   (ör. `xxxx.up.railway.app`) ve bir **TXT** (`_railway-verify...`).
2. Hostinger → **Domainler** → `uffle.com.tr` → **DNS / Ad Sunucuları**:
   - Önce Hostinger'ın hazır koyduğu `@` **A** kaydını ve `www` **CNAME** kaydını silin
     (park sayfasına gider, Railway kaydıyla çakışır).
   - Alt adresler için tür **CNAME**, Ad `panel` / `admin` / `api`, Hedef Railway'in verdiği adres.
   - Ana adres için tür **ALIAS** (Hostinger kökte CNAME yerine ALIAS kullanır),
     Ad `@`, Hedef Railway'in `web` için verdiği adres.
   - Railway'in gösterdiği her **TXT** kaydını da aynen ekleyin.
   - `www` için: tür CNAME, Ad `www`, Hedef `uffle.com.tr` (ya da Railway'de `web`'e
     `www.uffle.com.tr`'yi de ekleyip onun verdiği hedef).
3. Birkaç dakika–birkaç saat içinde Railway yeşil tik gösterir; HTTPS otomatik gelir.
4. Değişkenleri yeni adreslere çevirin (bu değerler derlemede gömülür, değişince
   servis kendiliğinden yeniden derlenir):
   - `@uff/restaurant-panel` ve `admin`: `NEXT_PUBLIC_API_URL=https://api.uffle.com.tr`
   - `web`: `EXPO_PUBLIC_API_URL=https://api.uffle.com.tr`, `SITE_URL=https://uffle.com.tr`
   - `api`: `PUBLIC_API_URL=https://api.uffle.com.tr` (iyzico dönüş adresi)
5. Eski `*.up.railway.app` adreslerini **silmeyin**: telefonlardaki eski APK'lar
   onları kullanıyor. Railway iki adresi birlikte yayınlar; API her kökene açık (CORS).

### 5e. Online kartla ödemeyi açın (iyzico)
Müşteri uygulamasında **Online kartla öde** seçeneği, api servisinde iyzico
anahtarları varsa görünür. Para tek ÜFF hesabında toplanır; restoranlara
hakedişi ÜFF öder. Kart bilgisi ÜFF sunucusuna hiç gelmez (iyzico'nun
güvenli ödeme sayfası, 3D Secure).

**Önce test (sandbox), gerçek para çekilmez:**
1. https://sandbox-merchant.iyzipay.com adresinde ücretsiz test hesabı açın.
2. **Ayarlar → Firma Ayarları**'ndan **API Anahtarı** ve **Güvenlik Anahtarı**'nı kopyalayın.
3. Railway'de **api** servisi → **Variables** → **Raw Editor** → ekleyin:

```
PAYMENT_PROVIDER=IYZICO
IYZICO_API_KEY=sandbox-...
IYZICO_SECRET_KEY=sandbox-...
IYZICO_BASE_URL=https://sandbox-api.iyzipay.com
```

4. API yeniden açılınca loglarda `Online ödeme açık: IYZICO (TEST ortamı)` yazar.
   Test kartı: `5528 7900 0000 0008` (son kullanma ileri bir tarih, CVC
   herhangi 3 hane). Diğer test kartları: https://docs.iyzico.com/ek-bilgiler/test-kartlari

**Canlıya geçiş:** iyzico üye işyeri başvurusu onaylanınca canlı paneldeki
anahtarları girin ve adresi değiştirin:

```
IYZICO_API_KEY=(canlı anahtar)
IYZICO_SECRET_KEY=(canlı güvenlik anahtarı)
IYZICO_BASE_URL=https://api.iyzipay.com
```

İsteğe bağlı değişkenler:
- `IYZICO_BUYER_EMAIL`: müşterinin e-postası yoksa iyzico'ya giden adres
  (iyzico zorunlu tutuyor). Kendi alan adınızdan bir adres yazın.
- `PUBLIC_API_URL`: API'nin dış adresi. Railway'de gerekmez (kendisi bulur);
  kendi alan adınızı bağlarsanız `https://api.uffle.com.tr` yazın.

Nasıl çalışır: müşteri kartla öde dediğinde sipariş **ödeme bekliyor** olur ve
restoran görmez. Ödeme alınınca restoran panelinde "💳 Online ödendi" etiketiyle
düşer (kurye kapıda para almaz). 20 dakikada ödenmezse sipariş kendiliğinden
iptal olur. Ödenmiş sipariş iptal/ret edilirse para otomatik iade edilir; iade
olmazsa yönetim panelinin ana ekranında **Online ödemeler** kartında görünür,
oradan tekrar denenebilir.

Ödenmiş sipariş restoran tarafından iptal/ret edilirse müşteriye "ÜFF cüzdana mı,
karta mı?" diye sorulur. Cüzdanı seçerse tutar ÜFFpara olarak hemen yüklenir
(1 ÜFFpara = 1 TL); 12 saat içinde seçmezse otomatik karta iade edilir.

### 5f. Bildirimler (push) ve şifre sıfırlama SMS'i

**Bildirimler (Android):** Expo bildirimleri Android'de Firebase (FCM) üzerinden gider.

1. https://console.firebase.google.com → yeni proje → Android uygulaması ekleyin,
   paket adı müşteri uygulamasının `app.json` içindeki `android.package` değeri.
2. İnen `google-services.json` dosyasını `apps/customer/` klasörüne koyun
   (git'e eklenmez; EAS'te `GOOGLE_SERVICES_JSON` adlı **dosya** değişkeni de olur).
3. Firebase → Proje ayarları → Hizmet hesapları → yeni özel anahtar (JSON) indirin,
   `npx eas-cli credentials` → Android → Google Service Account → FCM V1 olarak yükleyin.
4. Yeni APK derleyin. Eski APK'lar bildirim alamaz.

İsteğe bağlı api değişkenleri: `EXPO_ACCESS_TOKEN` (Expo hesabında "Enhanced push
security" açıksa), `PUSH_DISABLED=true` (bildirimleri tamamen kapatır).

**Şifremi unuttum:** api servisine Netgsm bilgileri eklenirse kod SMS ile gider:
`NETGSM_USERNAME`, `NETGSM_PASSWORD`, `NETGSM_HEADER` (onaylı SMS başlığı).
Eklenmezse kod yönetim panelinde **Destek → Şifre sıfırlama talepleri** bölümünde
görünür; kişiyi kayıtlı numarasından arayıp kodu siz söylersiniz.

**Platform ayarları:** Ücretsiz teslimat kampanyası ve sürpriz paket fiyat
sınırları yönetim panelinde **Ayarlar** sayfasından değiştirilir.

### 5g. Müşteri Hesabım: kayıtlı kartlar, güvenlik, ayarlar

Yeni ek ayar gerekmez; veritabanı değişikliği (`20261215220000_customer_account`)
api açılırken uygulanır. Yeni özelliklerin telefonda görünmesi için **yeni APK** gerekir.

- **Kayıtlı kartlarım:** Kart bilgisi ÜFF'te tutulmaz, iyzico'nun *kart saklama*
  özelliğinde saklanır. Müşteri iyzico ödeme sayfasında "Kartımı kaydet"i işaretlerse
  iyzico'nun verdiği anahtar hesaba yazılır ve kartlar Hesabım'da listelenir/silinir.
  iyzico üye işyeri panelinde kart saklama özelliğinin açık olması gerekir (açık
  değilse liste boş kalır, ödeme yine çalışır).
- **Güvenlik:** Müşteri şifresini değiştirebilir (diğer cihazlardaki oturumlar kapanır),
  başarılı/başarısız girişlerini görür. 5 hatalı denemeden sonra giriş 15 dakika kilitlenir.
- **Duyuru tercihleri:** Kampanya bildirimini kapatan müşteriye sürpriz paket bildirimi
  gitmez. E-posta/SMS tercihleri şimdilik yalnızca kaydedilir (toplu e-posta/SMS
  gönderimi henüz yok).

### 5b. (İsteğe bağlı) Paneli Railway yerine Vercel'e koymak
1. https://vercel.com → GitHub hesabınızla girin → **Add New…** → **Project**.
2. **Shaqqym/-FF** deposunun yanındaki **Import**'a basın.
3. **Root Directory** satırında **Edit** → `apps/restaurant-panel` seçin → **Continue**.
   Framework olarak **Next.js** kendiliğinden seçilir.
4. **Environment Variables** bölümünü açın:
   - Key: `NEXT_PUBLIC_API_URL`
   - Value: 4. adımdaki API adresi (ör. `https://api-xxxx.up.railway.app`, sonunda `/` olmadan)
5. **Deploy**'a basın. Bitince verilen adresi açın: ÜFF'LETEN giriş ekranı gelmeli.
   Örnek restoran girişi: `<restoran-slug>@ornek.uff` / `ornek1234`.

Not: Vercel'in ücretsiz Hobby planı kişisel/ticari olmayan kullanım içindir. Gerçek restoranlarla
para kazanmaya başlayınca Pro plana (aylık 20$) geçmek gerekir ya da panel Railway'de kalır.

### 6. API adresini Claude'a gönderin
4\. adımda aldığınız API adresini (ör. `https://api-xxxx.up.railway.app`) gönderin.
Müşteri uygulaması bu adrese bağlanacak şekilde ayarlanır ve telefona kurulabilir hale getirilir.

## Notlar

- `main` dalına her birleştirmede Railway iki servisi de kendiliğinden yeniden yayınlar.
- Veritabanı güncellemeleri (migration) API her açıldığında otomatik uygulanır (`apps/api/start.sh`).
- `SEED_SAMPLE_DATA=true` örnek Isparta restoranlarını yükler. Gerçek restoranlar gelince
  bu satırı silin (zaten yüklenmiş örnekler veritabanında kalır).
- Komisyon oranı geçicidir (%10). Gerçek oran belli olunca `RESTAURANT_COMMISSION_PERCENT` değerini değiştirin.
- Bir şey ters giderse: kutucuk → **Deployments** → en üstteki kayıt → **View Logs**.
