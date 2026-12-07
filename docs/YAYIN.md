# ÜFF'ü sunucuya yayınlama (Railway)

Bu rehber API'yi, veritabanını ve ÜFF'LETEN restoran panelini internette, bilgisayarınız
kapalıyken de çalışacak şekilde yayınlar. Müşteri uygulaması daha sonra bu sunucuya bağlanır.

Sunucuda 3 parça çalışır:

| Parça | Ne işe yarar | Railway'deki adı |
|---|---|---|
| PostgreSQL | Veritabanı | `Postgres` |
| API (NestJS) | Uygulamanın beyni | `api` |
| ÜFF'LETEN (Next.js) | Restoran paneli | `panel` |

Redis şu an kodda kullanılmadığı için eklenmedi.

## Maliyet

- **Deneme (Trial):** Kart gerekmeden tek seferlik 5$ kredi verilir. Denemek için yeter.
- **Hobby:** Aylık 5$. İçinde 5$ kullanım hakkı var. Bu üç parça az trafikte genelde bu sınırda kalır.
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
