# ÜFF'ü App Store'a çıkarma rehberi

Bu rehber müşteri uygulamasını (apps/customer) iPhone için App Store'a
göndermek içindir. Mac gerekmez: uygulama Expo (EAS) bulutunda derlenir ve
oradan doğrudan App Store Connect'e yüklenir.

**Süreler:** Apple Developer hesabı onayı şahıs hesabında genelde 1-2 gün
(bazen daha uzun), şirket hesabında D-U-N-S numarasıyla 1-2 hafta. Uygulama
incelemesi genelde 1-3 gün. Yani "bugün gönder, yarın mağazada" garanti değil.

---

## 0. Uygulamada hazır olanlar (bu PR)

| Apple şartı | Durum |
| --- | --- |
| Uygulama içinden hesap silme (Kural 5.1.1(v)) | Hesabım > Kullanıcı bilgileri > **Hesabı sil** (Hesabım'ın en altında da "Hesabımı sil" satırı var). Şifre + ikinci onay. Sipariş kayıtları kişisel bilgisi çıkarılarak saklanır. |
| Gizlilik politikası bağlantısı | Web sitesinde **/gizlilik** (ve /gizlilik-sozlesmesi), uygulamada Hesabım > Gizlilik politikası |
| Destek bağlantısı | Web sitesinde **/destek**, hesap silme açıklaması **/hesap-silme** |
| İnceleme için deneme hesabı | `REVIEW_ACCOUNT_PASSWORD` ile otomatik kurulur (aşağıda 2. adım) |
| Her zaman açık restoran | "ÜFF Deneme Mutfağı": **yalnızca deneme hesabına görünür**, gerçek müşteriler görmez |
| iOS ayarları | bundle id `com.uff.app`, yalnızca iPhone (iPad ekran görüntüsü gerekmesin diye), şifreleme beyanı hazır, Türkçe |
| Simge | Metalik yılbaşı simgesi (bordo #8C1F31 zemin, altın kase, gümüş kar) |
| İzinler | Uygulama yalnızca **bildirim** izni ister. Konum, kamera, fotoğraf, rehber kullanılmıyor, bu yüzden izin açıklaması gerekmiyor. |

---

## 1. Sunucu ve web sitesi (Railway)

1. Bu PR'ı birleştir (altın vurgu #25 ve yılbaşı simgesi #26 da içinde).
   API açılışta yeni tabloyu kendisi günceller.
2. **api** servisi > Variables:
   - `REVIEW_ACCOUNT_PASSWORD` = en az 8 karakterli bir şifre (ör. `Inceleme2026!`).
     API her açılışta deneme hesabını ve test restoranını kurar/günceller.
   - İstersen `REVIEW_ACCOUNT_PHONE` (varsayılan `05559990000`).
3. **web** servisini yayına al (docs/YAYIN.md 5d). Apple'a vereceğin
   gizlilik ve destek adresleri bu siteden açılmalı:
   - `https://<web-adresin>/gizlilik`
   - `https://<web-adresin>/destek`
4. `packages/shared/src/legal.ts` içindeki `COMPANY_INFO`'yu gerçek bilgilerle
   doldur. En azından **e-posta ve telefon** gerçek olmalı (destek sayfasında
   görünür; Apple destek sayfasında iletişim bilgisi arar).
5. `apps/customer/eas.json` > `production` > `EXPO_PUBLIC_SITE_URL` alanında web
   sitesinin adresi yazılı: `https://uffle.com.tr` (alan adı değişirse burayı güncelle).
   Boş kalırsa uygulamadaki "Gizlilik politikası" ve "Destek sayfası" satırları
   gizlenir (KVKK metni yine uygulama içinde açılır).

Deneme hesabının çalıştığını kontrol: telefonda uygulamaya `05559990000` ve
şifrenle gir; listede "ÜFF Deneme Mutfağı" görünmeli. Normal hesapta görünmemeli.
Bu restorana gelen deneme siparişlerini panelde görmek için panele
`inceleme@uff.app` + aynı şifreyle girebilirsin.

---

## 2. Apple Developer hesabı (99 $/yıl)

1. iPhone'a **Apple Developer** uygulamasını indir (App Store'dan).
2. Apple ID'nde iki adımlı doğrulama açık olmalı.
3. Uygulamada **Hesap > Apple Developer Program'a kaydol**. Şahıs (Individual)
   seç: en hızlı yol, mağazada satıcı olarak senin adın görünür. Kimlik
   kartını telefonla taratman istenir.
4. Ödemeyi yap, onay e-postasını bekle (genelde 1-2 gün).

Şirket adıyla görünmek istersen "Organization" seçilir; D-U-N-S numarası ister
ve haftalar sürebilir. Sonradan şahıstan şirkete geçiş yapılabilir.

---

## 3. App Store Connect'te uygulamayı aç

[appstoreconnect.apple.com](https://appstoreconnect.apple.com) > Uygulamalar > **+ Yeni Uygulama**

- Platform: iOS
- Ad: **ÜFF: Isparta Yemek Siparişi** (adı alınmışsa başka bir tane dene)
- Birincil dil: **Türkçe**
- Paket kimliği (Bundle ID): **com.uff.app** (listede yoksa önce 4. adımdaki
  derleme onu oluşturur, sonra buraya dön)
- SKU: `uff-ios`
- Kullanıcı erişimi: Tam erişim

---

## 4. iOS derlemesi (Windows'ta PowerShell)

```powershell
cd "C:\Users\AzizTanış\Desktop\ÜFF"
git checkout main
git pull
pnpm install
cd apps\customer
npx eas-cli build -p ios --profile production
```

Sorulara cevaplar:
- "Do you want to log in to your Apple account?" → **Yes**, Apple ID ve şifren, gelen kod.
- Sertifika (Distribution Certificate) ve Provisioning Profile → **Yes, oluştur**.
- "Would you like to set up Push Notifications?" → **Yes** (bildirimler için anahtar oluşturur).

Derleme Expo bulutunda 15-30 dakika sürer. Bittiğinde:

```powershell
npx eas-cli submit -p ios --latest
```

Apple ID ile giriş yap; ilk seferde App Store Connect API anahtarı oluşturmayı
önerirse **Yes** de. Yükleme bitince App Store Connect > TestFlight'ta 10-30
dakika "İşleniyor" görünür.

İstersen önce **TestFlight** ile kendi iPhone'unda dene: TestFlight > İç Test >
kendini ekle, iPhone'a TestFlight uygulamasını indir.

---

## 5. App Store Connect formu

### Uygulama Bilgileri
- Alt başlık: **Yerel restoranlar kapında**
- Kategori: **Yemek ve İçecek** (ikincil: Yaşam Tarzı)
- İçerik hakları: üçüncü taraf içeriği yok
- Yaş derecelendirmesi: anketteki her soruya **Hayır/Yok** → **4+**
  (Oyunlar kumar değil, para ödülü yok; "Simüle kumar" sorusuna Hayır.)

### Fiyat ve Bulunabilirlik
- Fiyat: **Ücretsiz**
- Ülkeler: yalnızca **Türkiye** (sonra açılabilir)

### Uygulama Gizliliği
- Gizlilik politikası URL'si: `https://<web-adresin>/gizlilik`
- "Veri topluyor musunuz?" → **Evet**. Seçilecekler (hepsi: *Uygulama İşlevselliği*,
  *Kullanıcıya bağlı: Evet*, *İzleme için: Hayır*):
  - İletişim Bilgileri: **Ad**, **E-posta adresi**, **Telefon numarası**, **Fiziksel adres**
  - Kullanıcı İçeriği: **Müşteri Desteği**, **Diğer Kullanıcı İçeriği** (yorumlar)
  - Tanımlayıcılar: **Kullanıcı Kimliği**
  - Satın Almalar: **Satın Alma Geçmişi**
- Ödeme bilgisi (kart) iyzico'nun kendi sayfasında alınır; ÜFF kartı görmez.
- Reklam yok, takip yok: "Bu uygulama izleme yapıyor mu?" → **Hayır**.

### Sürüm sayfası (1.0)
- Ekran görüntüleri: **iPhone 6,9 inç** bölümüne project files
  `app-store/ekran-goruntuleri/` içindeki 1290×2796 görselleri yükle (en az 3,
  en çok 10). 6,5 inç bölümü boş kalabilir; Apple 6,9'dakileri küçültür.
- Tanıtım metni, açıklama, anahtar kelimeler: aşağıdaki **Mağaza metinleri**.
- Destek URL'si: `https://<web-adresin>/destek`
- Pazarlama URL'si: (isteğe bağlı) web sitesi ana sayfası
- Telif hakkı: `2026 <şirket unvanı ya da adın>`
- Derleme (Build): TestFlight'ta işlenen sürümü seç
- Şifreleme sorusu çıkarsa: **Standart şifreleme / muafiyet yok → Hayır**
  (app.json'da zaten beyan edildi)

### App Review Bilgileri
- Oturum açma gerekli: **Evet**
  - Kullanıcı adı: `05559990000`
  - Şifre: Railway'deki `REVIEW_ACCOUNT_PASSWORD`
- İletişim: adın, telefonun, e-postan
- Notlar (İngilizce yaz, inceleyenler İngilizce okur):

```
ÜFF is a local food ordering app for restaurants in Isparta, Turkey.
Sign in on the "Hesabım" (Account) tab with the demo account above
(phone number + password). After signing in, go to the "Keşfet" (Home)
tab; the test restaurant "ÜFF Deneme Mutfağı" is always open and
only visible to this demo account. Choose any neighbourhood, add items,
and place an order with "Kapıda nakit" (cash on delivery). No real food is
prepared or delivered.

Account deletion: Hesabım > Kullanıcı bilgileri > Hesabı sil (also "Hesabımı sil"
at the bottom of the Account tab).

The app sells physical goods (restaurant food) only. Online card payment
is handled by iyzico, a licensed Turkish payment institution; there are no
digital goods or in-app purchases. The in-app points (ÜFFpara) are earned
from simple puzzle games after a delivered order and can only be used as
a discount on food orders; they cannot be purchased.
```

Sonra **İncelemeye Gönder**.

---

## 6. Mağaza metinleri (taslak)

**Ad (30):** ÜFF: Isparta Yemek Siparişi

**Alt başlık (30):** Yerel restoranlar kapında

**Tanıtım metni (170):**
Isparta'nın restoranları tek uygulamada! Menülere bak, sepetini doldur, siparişini anlık takip et. Kampanyalar sepetine otomatik uygulanır.

**Açıklama:**

```
ÜFF, Isparta'nın yerel yemek siparişi uygulaması. Mahalleni seç, açık restoranları gör, menülere ve fiyatlara göz at, siparişini birkaç dokunuşla ver.

NEDEN ÜFF?
• Isparta'nın restoranları tek yerde: kebap, pide, lahmacun, ev yemekleri ve daha fazlası
• Siparişini anlık takip et: onay, hazırlanıyor, yolda, teslim edildi
• Tahmini hazırlanma ve varış süresi geri sayımı
• Restoranı ya da kuryeyi tek dokunuşla ara
• Kampanyalar ve ücretsiz teslimat fırsatları sepetine otomatik uygulanır
• Sürpriz paketler: gün sonunda kalan lezzetler uygun fiyata
• Kapıda nakit, kapıda kart ya da güvenli online kartla ödeme
• Teslimattan sonra kısa bir oyun oyna, ÜFFpara kazan, sonraki siparişinde kullan
• Restoranları ve siparişlerini puanla, yorum yaz
• Kayıtlı adresler, kayıtlı kartlar, açık ve koyu tema

GÜVENLİ
Kart bilgilerin ÜFF'te değil, lisanslı ödeme kuruluşu iyzico'da saklanır. Giriş geçmişini Hesabım > Güvenlik'ten izleyebilir, hesabını istediğin zaman uygulamadan silebilirsin.

Sorun mu var? Hesabım > Yardım ve şikayet merkezi'nden bize yazabilirsin.
```

**Anahtar kelimeler (100, virgülle, boşluksuz):**
`yemek,sipariş,isparta,restoran,kebap,pide,lahmacun,paket,teslimat,ev yemeği,eğirdir,yalvaç,döner`

**Bu sürümdeki yenilikler:** İlk sürüm.

---

## 7. Sık ret sebepleri ve çözümleri

- **"Demo hesabıyla giriş yapılamadı"**: Railway'de `REVIEW_ACCOUNT_PASSWORD`
  var mı, API yeniden başladı mı? Logda "İnceleme hesabı hazır" yazmalı.
- **"Uygulama boş / restoran yok"**: Deneme hesabıyla girince listede
  "ÜFF Deneme Mutfağı" görünmeli. Panelden kapatma.
- **Gizlilik / destek linki açılmıyor**: web servisi yayında mı?
- **5.1.1(v) hesap silme**: zaten var; notlarda yerini yazdık.
- **"Sign in with Apple" istemesi**: yalnızca Google/Facebook gibi başka
  girişler olsaydı gerekirdi. ÜFF kendi telefon+şifre girişini kullanıyor,
  gerek yok.
- **SMS doğrulaması**: Apple şart koşmuyor, ama sahte hesaplara karşı yayından
  sonra eklenmesi önerilir.

## 8. Yılbaşından sonra

`app.json`'da `icons/yilbasi/` yollarını `icons/normal/` yap, sürümü
`1.0.1` yap, yeniden derle ve gönder (yeni simge yalnızca yeni sürümle gelir).
