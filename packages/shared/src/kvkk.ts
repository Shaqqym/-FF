/**
 * Müşteri uygulaması KVKK aydınlatma metni.
 *
 * TASLAK: Bu metin hukuki danışmanlık değildir. Yayından önce bir avukata
 * kontrol ettirilmeli; şirket unvanı, adresi ve iletişim bilgileri
 * doldurulmalıdır. Metin değişince KVKK_VERSION artırılır ve müşterilerden
 * yeniden onay istenir.
 */
export const KVKK_VERSION = '2026-12-11-taslak';

export interface KvkkText {
  version: string;
  title: string;
  /** Uygulamada metnin üstünde gösterilir (taslak uyarısı) */
  draftNotice: string | null;
  sections: { heading: string; body: string }[];
  /** Onay kutusunun yazısı */
  consentLabel: string;
}

export const KVKK_TEXT: KvkkText = {
  version: KVKK_VERSION,
  title: 'Kişisel Verilerin Korunması Aydınlatma Metni',
  draftNotice: 'Taslak metindir, hukuki kontrolden sonra güncellenecektir.',
  sections: [
    {
      heading: '1. Veri sorumlusu',
      body:
        '6698 sayılı Kişisel Verilerin Korunması Kanunu ("KVKK") kapsamında kişisel verileriniz, ' +
        'veri sorumlusu sıfatıyla ÜFF (bundan sonra "ÜFF") tarafından aşağıda açıklanan şekilde işlenir. ' +
        '[Şirket unvanı, MERSİS no, adres ve KEP adresi buraya yazılacak.]',
    },
    {
      heading: '2. İşlenen kişisel veriler',
      body:
        'Kimlik (ad soyad), iletişim (cep telefonu, teslimat adresi ve mahalle), müşteri işlem ' +
        '(sipariş içeriği, tutarlar, ödeme yöntemi, sipariş notu, puan ve yorumlar, cüzdan hareketleri) ' +
        've işlem güvenliği (hesap şifresinin geri döndürülemez özeti, oturum kayıtları) verileriniz işlenir.',
    },
    {
      heading: '3. İşleme amaçları',
      body:
        'Hesabınızı oluşturmak ve yönetmek; siparişinizi restorana iletmek, hazırlanmasını ve size ' +
        'teslim edilmesini sağlamak; sipariş durumu hakkında bilgi vermek; restoran ve kuryenin sizinle ' +
        'iletişime geçebilmesi; puan, cüzdan ve kampanya hizmetlerini sunmak; şikâyet ve talepleri ' +
        'yanıtlamak; hizmet güvenliğini sağlamak ve kötüye kullanımı önlemek; yasal yükümlülükleri yerine getirmek.',
    },
    {
      heading: '4. Hukuki sebepler',
      body:
        'Verileriniz KVKK m.5/2 uyarınca; bir sözleşmenin kurulması veya ifasıyla doğrudan ilgili ' +
        'olması (c), veri sorumlusunun hukuki yükümlülüğünü yerine getirmesi (ç), bir hakkın tesisi, ' +
        'kullanılması veya korunması (e) ve temel hak ve özgürlüklerinize zarar vermemek kaydıyla ' +
        'meşru menfaatimiz (f) hukuki sebeplerine dayanılarak işlenir.',
    },
    {
      heading: '5. Aktarım',
      body:
        'Siparişinizi yerine getirebilmek için ad soyad, telefon, teslimat adresi ve sipariş içeriğiniz ' +
        'siparişi verdiğiniz restorana ve onun kuryesine aktarılır. Veriler ayrıca barındırma ve ' +
        'altyapı hizmeti aldığımız tedarikçilere (sunucular yurt dışında olabilir), talep hâlinde ' +
        'yetkili kamu kurum ve kuruluşlarına aktarılabilir. Yurt dışına aktarım KVKK m.9 ' +
        'hükümlerine uygun şekilde yapılır.',
    },
    {
      heading: '6. Toplama yöntemi',
      body:
        'Verileriniz ÜFF mobil uygulaması üzerinden, hesap oluştururken ve sipariş verirken ' +
        'elektronik ortamda, otomatik yollarla toplanır.',
    },
    {
      heading: '7. Saklama süresi',
      body:
        'Verileriniz işleme amacının gerektirdiği süre ve ilgili mevzuatta öngörülen süreler ' +
        'boyunca saklanır; süre dolunca silinir, yok edilir veya anonim hâle getirilir.',
    },
    {
      heading: '8. Haklarınız',
      body:
        'KVKK m.11 uyarınca; verilerinizin işlenip işlenmediğini öğrenme, işlenmişse bilgi talep etme, ' +
        'amacına uygun kullanılıp kullanılmadığını öğrenme, aktarıldığı üçüncü kişileri bilme, eksik ' +
        'veya yanlış işlenmişse düzeltilmesini, şartları oluşmuşsa silinmesini isteme, bu işlemlerin ' +
        'aktarılan üçüncü kişilere bildirilmesini isteme, otomatik sistemlerle analiz sonucu aleyhinize ' +
        'bir sonuca itiraz etme ve kanuna aykırı işleme nedeniyle zararın giderilmesini talep etme ' +
        'haklarına sahipsiniz. Başvurularınızı [e-posta / KEP adresi] üzerinden iletebilirsiniz.',
    },
  ],
  consentLabel: 'KVKK Aydınlatma Metni\'ni okudum, kişisel verilerimin bu metinde açıklandığı şekilde işlenmesini onaylıyorum.',
};
