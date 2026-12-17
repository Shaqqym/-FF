# ÜFF'ü Google Play'e çıkarma rehberi

Bu rehber müşteri uygulamasını (apps/customer) Android için Google Play'e
göndermek içindir. Derleme Expo (EAS) bulutunda yapılır; Android Studio gerekmez.

**En önemli bilgi (süre):** 13 Kasım 2023'ten sonra açılan **şahıs (Personal)**
geliştirici hesaplarında Google, uygulamayı herkese açmadan önce **kapalı test**
ister: en az **12 test kullanıcısı**, **14 gün boyunca kesintisiz** teste kayıtlı
kalmalı. Sonra Play Console'da "Üretime erişim başvurusu" yapılır, cevabı
genelde birkaç gün sürer. Yani şahıs hesapla mağazada herkese görünmek en erken
**3 hafta** civarı. **Şirket (Organization)** hesabında bu kural yok ama D-U-N-S
numarası ve şirket belgeleri ister.

---

## 0. Uygulamada hazır olanlar

| Google şartı | Durum |
| --- | --- |
| Paket adı | `com.uff.app` (app.json). **Play'e ilk yüklemeden sonra hiç değişmez.** |
| Yükleme biçimi | `production` profili **AAB** (app-bundle) üretir; `preview` profili APK (deneme) |
| Sürüm numarası | `appVersionSource: remote` + `autoIncrement`: her derlemede versionCode kendiliğinden artar |
| İmza anahtarı | Expo'da saklı (yükleme anahtarı). Play App Signing ilk yüklemede otomatik açılır |
| Hedef API seviyesi | Expo SDK 58, Play'in istediği Android 16 (API 36) hedefini karşılar |
| İzinler | Yalnızca internet + bildirim. Depolama, mikrofon, "diğer uygulamaların üstünde göster" izinleri app.json `blockedPermissions` ile kapatıldı (Google bunları gerekçe sorar) |
| Hesap silme (uygulama içi) | Hesabım > Kullanıcı bilgileri > **Hesabı sil** |
| Hesap silme (web adresi) | `https://uffle.com.tr/hesap-silme` (Play bunu ayrıca ister) |
| Gizlilik politikası | `https://uffle.com.tr/gizlilik` |
| İnceleme hesabı | `REVIEW_ACCOUNT_PASSWORD` ile otomatik kurulur (docs/APP_STORE.md 1. adım) |
| Mağaza görselleri | project files `google-play/` (aşağıda 6. adım) |

---

## 1. Önce bitmesi gerekenler

1. **Alan adı ve web sitesi** (PR #32): `https://uffle.com.tr/gizlilik` ve
   `https://uffle.com.tr/hesap-silme` tarayıcıda açılmalı. Google ikisini de kontrol eder.
2. Railway **api** servisinde `REVIEW_ACCOUNT_PASSWORD` tanımlı olmalı (App Store
   için zaten yapılıyor; aynı hesap Google için de kullanılır).
3. `packages/shared/src/legal.ts` > `COMPANY_INFO`: gerçek e-posta ve telefon.
4. Bu PR ve PR #32 main'de olmalı (uygulama `api.uffle.com.tr` adresine bağlansın).

---

## 2. Google Play geliştirici hesabı (bir kerelik 25 $)

1. [play.google.com/console/signup](https://play.google.com/console/signup) adresine git,
   Google hesabınla gir (iş için ayrı bir Gmail önerilir).
2. Hesap türü: **Kendim (Personal)** ya da **Kuruluş (Organization)**.
   - Şahıs: hızlı açılır, ama yukarıdaki 12 kişi / 14 gün kapalı testi zorunlu.
   - Kuruluş: şirketin varsa ve D-U-N-S numaran varsa (yoksa almak 1-2 hafta).
3. 25 $ öde (kredi/banka kartı, yurtdışı alışverişe açık olmalı).
4. **Kimlik doğrulama:** nüfus cüzdanı / kimlik kartı fotoğrafı yüklenir, ad-soyad
   ve adres kimlikle birebir aynı olmalı. Onay birkaç saat ile birkaç gün sürer.
5. **Android cihaz doğrulaması:** Google senden bir Android telefona
   **Play Console** uygulamasını kurup aynı hesapla girmeni ister. Bunu yap.
6. İletişim telefonu ve e-posta doğrulaması (SMS kodu, e-posta linki).

---

## 3. Android derlemesi (AAB) — Windows PowerShell

```powershell
cd "C:\Users\AzizTanış\Desktop\ÜFF"
git checkout main
git pull
pnpm install
cd apps\customer
npx eas-cli build -p android --profile production
```

- Keystore sorarsa: **mevcut olanı kullan** (Expo'da zaten var, APK'larla aynı).
- 15-30 dakika sürer. Bitince komutun verdiği linkte (expo.dev) **.aab**
  dosyasını indir. Bu dosya telefona kurulmaz, yalnızca Play'e yüklenir.
  Telefonda denemek için yine `--profile preview` (APK) kullan.

---

## 4. Play Console'da uygulamayı oluştur

**Tüm uygulamalar > Uygulama oluştur**

- Uygulama adı: **ÜFF: Isparta Yemek Siparişi** (en çok 30 karakter)
- Varsayılan dil: **Türkçe – tr-TR**
- Uygulama mı oyun mu: **Uygulama**
- Ücretsiz mi ücretli mi: **Ücretsiz** (sonradan ücretliye çevrilemez; ÜFF için doğru olan ücretsiz)
- Beyanlar: geliştirici politikaları ve ABD ihracat yasaları kutularını işaretle.

Sonra **Kontrol paneli**'nde "Uygulamanızı ayarlayın" listesi çıkar. Aşağıdaki
5. adım o listenin cevaplarıdır.

---

## 5. "Uygulamanızı ayarlayın" formları

### Gizlilik politikası
`https://uffle.com.tr/gizlilik`

### Uygulama erişimi
**Tüm işlevler veya bazı işlevler kısıtlanmış** seç > **Talimat ekle**:
- Ad: `Demo hesabı`
- Kullanıcı adı: `05559990000`
- Şifre: Railway'deki `REVIEW_ACCOUNT_PASSWORD`
- Diğer bilgiler (İngilizce):

```
Sign in on the "Hesabım" (Account) tab with this phone number and password.
Then open "Keşfet" (Home): the test restaurant "ÜFF Deneme Mutfağı" is always
open and only visible to this demo account. Pick any neighbourhood, add items
and order with "Kapıda nakit" (cash on delivery). No real food is delivered.
```

### Reklamlar
**Hayır, uygulamamda reklam yok.**

### İçerik derecelendirmesi (IARC anketi)
- E-posta: kendi e-postan. Kategori: **Diğer tüm uygulama türleri**.
- Şiddet, cinsellik, küfür, uyuşturucu, kumar: hepsi **Hayır**.
  (Teslimattan sonraki kelime oyunu kumar değil: para yatırılmıyor, ödül
  yalnızca indirim puanı.)
- **Kullanıcılar etkileşim kuruyor / içerik paylaşıyor mu?** → **Evet**
  (restoran yorumları başkalarına görünüyor). Kullanıcıların konumunu paylaşıyor mu → **Hayır**.
- Dijital ürün satın alma → **Hayır** (yalnızca yemek, yani fiziksel ürün).
- Sonuç genelde **3+ / Herkes** ya da kullanıcı etkileşimi notuyla **7+/12+** çıkar; ikisi de olur.

### Hedef kitle ve içerik
- Hedef yaş grubu: yalnızca **18 ve üzeri** işaretle (online ödeme var; çocuklara
  yönelik "Aileler" kuralları devreye girmesin).
- Uygulama çocukların ilgisini çekebilir mi → **Hayır**.

### Veri güvenliği (Data safety)
- Veri topluyor ya da paylaşıyor musunuz → **Evet**
- Tüm veriler aktarım sırasında şifreleniyor mu → **Evet** (https)
- Kullanıcı veri silme isteğinde bulunabilir mi → **Evet**
- Hesap silme URL'si: `https://uffle.com.tr/hesap-silme`
- Hesap oluşturma: **Telefon numarası + şifre** (uygulama içi hesap)

Toplanan veriler (her biri için: **Toplanır: Evet, Paylaşılır: Hayır*, İşleme
geçici değil, Zorunlu, Amaç: Uygulama işlevselliği + Hesap yönetimi**):

| Play'deki başlık | Seçilecek | Neden |
| --- | --- | --- |
| Kişisel bilgiler | **Ad**, **E-posta adresi**, **Telefon numarası**, **Adres** | Kayıt, teslimat |
| Finansal bilgiler | **Satın alma geçmişi** | Siparişlerim |
| Uygulama etkinliği | **Diğer kullanıcı tarafından oluşturulan içerik** | Yorumlar, destek mesajları |
| Uygulama etkinliği | **Uygulama etkileşimleri** | Oyun puanları, ÜFFpara hareketleri |
| Cihaz veya diğer kimlikler | **Cihaz veya diğer kimlikler** | Bildirim (push) anahtarı |

\* "Paylaşılır" sorusu: restorana ve kuryeye ad/telefon/adres gitmesi siparişin
kendisi için olduğundan Google'ın tanımında "paylaşma" sayılmaz; **Hayır** de.
Kart bilgileri iyzico'nun kendi ödeme sayfasında girilir, ÜFF görmez ve saklamaz;
bu yüzden "Ödeme bilgileri" işaretlenmez. Konum (GPS) kullanılmıyor.

### Devlet uygulaması / Finansal özellikler / Sağlık / Haber
Hepsi **Hayır / Hiçbiri**.

### Mağaza ayarları
- Kategori: **Yiyecek ve İçecek**
- Etiketler: Yemek siparişi, Restoran (listeden en yakınları)
- İletişim e-postası (zorunlu, mağazada görünür), telefon (isteğe bağlı),
  web sitesi: `https://uffle.com.tr`

---

## 6. Ana mağaza girişi (görseller ve metinler)

Görseller project files **`google-play/`** klasöründe hazır:

| Play alanı | Dosya | Ölçü |
| --- | --- | --- |
| Uygulama simgesi | `google-play/uygulama-simgesi-512.png` | 512×512 (metalik yılbaşı simgesi) |
| Öne çıkan görsel | `google-play/one-cikan-gorsel-1024x500.png` | 1024×500 |
| Telefon ekran görüntüleri | `google-play/ekran-goruntuleri/` (6 adet) | 1080×1920 |

Tablet ekran görüntüleri zorunlu değil, boş bırak.
App Store'daki 1290×2796 görseller Play'de **kullanılamaz** (Play en-boy oranı
en fazla 2:1 kabul ediyor), bu yüzden ayrı hazırlandı.

**Kısa açıklama (80):**
`Isparta'nın restoranları tek uygulamada. Sipariş ver, anlık takip et, puan kazan.`

**Tam açıklama (4000):** docs/APP_STORE.md 6. bölümdeki **Açıklama** metninin
aynısını yapıştır.

Yılbaşından sonra simgeyi değiştirirsen (app.json `icons/normal/`), buradaki
512'lik simgeyi de yenisiyle değiştir.

---

## 7. İlk yükleme: kapalı test (şahıs hesap için zorunlu)

1. **Test ve yayın > Test > Kapalı test** > "Alfa" kanalı > **Test kullanıcıları**
   sekmesi > **E-posta listesi oluştur**: en az **12** (güvenli olsun diye 15-20)
   kişinin **Gmail** adresini ekle. Aile, arkadaş, restoran sahipleri, kuryeler.
2. **Yeni sürüm oluştur** > 3. adımda indirdiğin **.aab**'yi sürükle.
   - Sürüm adı otomatik gelir. Sürüm notu: `İlk sürüm.`
3. **Ülkeler/bölgeler**: Türkiye.
4. **İncelemeye gönder.** İlk inceleme birkaç saat ile birkaç gün sürer.
5. Onaylanınca "Test kullanıcıları" sekmesindeki **"Web'de katıl"** linkini 12
   kişiye gönder. Her biri:
   - linke telefonundaki Gmail hesabıyla girip **"Test kullanıcısı ol"**a basar,
   - Play Store'dan uygulamayı indirir,
   - **14 gün boyunca testten çıkmaz** (uygulamayı silmesin; birkaç gün açıp
     bakması yeter). Google katılımcı sayısını sayar; 12'nin altına düşerse 14 gün baştan başlar.
6. 14 gün dolunca Kontrol paneli'nde **"Üretime erişim başvurusu yap"** düğmesi
   açılır. Sorulara kısa, dürüst cevaplar ver (kaç kişi test etti, ne geri bildirim
   aldın, neyi düzelttin). Bu sürede en az bir güncelleme yüklemek (ör. küçük bir
   düzeltme) başvuruyu güçlendirir.
7. Onay gelince **Üretim** kanalında yeni sürüm oluştur, aynı AAB'yi
   (ya da yenisini) seç, **İncelemeye gönder**.

Şirket hesabındaysan 1-6'yı atlayıp doğrudan **Üretim**'e yükleyebilirsin
(yine de önce **Dahili test** ile kendin denemen iyi olur).

---

## 8. Sonraki güncellemeler (isteğe bağlı otomatik gönderim)

İlk AAB'yi Google kuralı gereği elle yüklemek zorundasın. Sonrakileri
`eas submit` ile tek komutla gönderebilirsin:

1. Google Cloud'da bir **hizmet hesabı** oluştur, JSON anahtarını indir
   (Expo rehberi: docs.expo.dev > Submit > Android > "Creating a Google Service Account").
2. Play Console > **Kullanıcılar ve izinler** > o hizmet hesabının e-postasını
   davet et, "Sürümleri yayınla" yetkisi ver.
3. JSON dosyasını `apps/customer/play-service-account.json` olarak kaydet
   (repoya girmez, .gitignore'da).
4. ```powershell
   cd apps\customer
   npx eas-cli build -p android --profile production
   npx eas-cli submit -p android --latest
   ```
   eas.json'daki ayar sürümü **Dahili test** kanalına **taslak** olarak koyar;
   Play Console'dan kontrol edip istediğin kanala yükseltirsin.

---

## 9. Android bildirimleri (push) için Firebase

Android'de push bildirimi, Expo üzerinden de olsa **Firebase Cloud Messaging (FCM)**
anahtarı ister. Bu yapılmazsa uygulama çalışır ama **bildirim gelmez**
(sipariş durumu bildirimleri dahil).

1. [console.firebase.google.com](https://console.firebase.google.com) > Proje oluştur (`uff`).
2. **Android uygulaması ekle** > paket adı `com.uff.app` > `google-services.json`'u indir.
3. Dosyayı `apps/customer/google-services.json` olarak koy ve app.json'da
   `android` altına `"googleServicesFile": "./google-services.json"` ekle
   (istersen bu adımı Claude'a yaptır, dosyayı göndermen yeter).
4. Firebase > Proje ayarları > **Hizmet hesapları** > yeni özel anahtar oluştur (JSON).
5. `npx eas-cli credentials` > Android > production > **Google Service Account**
   > **Manage your FCM V1 service account key** > bu JSON'u yükle.
6. Yeniden derle (yeni AAB / APK).

---

## 10. Sık ret sebepleri

- **"Uygulamaya giriş yapılamadı"**: `REVIEW_ACCOUNT_PASSWORD` Railway'de var mı,
  "Uygulama erişimi" formuna doğru yazıldı mı?
- **Gizlilik politikası / hesap silme linki açılmıyor**: web sitesi yayında mı?
- **Veri güvenliği formu uyuşmuyor**: Google uygulamanın gerçekten neyi topladığını
  tarar; yukarıdaki tabloyu birebir doldur, eksik bırakma.
- **Kapalı test şartı tamamlanmadı**: 12 kişi 14 gün boyunca kayıtlı kalmalı,
  sayı düşerse süre sıfırlanır.
- **Paket adı kullanımda**: `com.uff.app` başka biri tarafından Play'de alınmışsa
  yükleme reddedilir. O zaman app.json'da `android.package`'ı ör.
  `tr.com.uffle.app` yap ve yeniden derle (ilk yüklemeden önce değiştirmek serbest).
