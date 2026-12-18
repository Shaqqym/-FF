import { KVKK_TEXT } from './kvkk.js';
import { COMPANY_INFO, companyFields, companyLine, contactLine } from './company.js';

export { COMPANY_INFO, companyFields, companyLine, contactLine };

/**
 * Web sitesindeki yasal sayfalar (ödeme kuruluşu başvurusu ve mevzuat için).
 *
 * Not: Bu metinler hukuki danışmanlık değildir; bir avukata kontrol ettirilmesi
 * önerilir. Şirket bilgileri tek yerde: company.ts COMPANY_INFO.
 */
export interface LegalPage {
  /** Adres: https://site/<slug> */
  slug: string;
  /** Alt bilgi (footer) bağlantısında görünen kısa ad */
  linkLabel: string;
  title: string;
  /** Sayfanın üstünde gösterilir (taslak uyarısı) */
  draftNotice: string | null;
  sections: { heading: string; body: string }[];
}

const c = COMPANY_INFO;
const companyBlock = () => companyFields().map(([k, v]) => `${k}: ${v}`).join('\n');

export const LEGAL_PAGES: LegalPage[] = [
  {
    slug: 'hakkimizda',
    linkLabel: 'Hakkımızda',
    title: 'Hakkımızda',
    draftNotice: null,
    sections: [
      {
        heading: 'ÜFF nedir?',
        body:
          'ÜFF, Isparta’daki restoranlardan online yemek siparişi verebileceğiniz yerel bir sipariş ' +
          'platformudur. Restoranların menülerini ve fiyatlarını görür, sepetinizi oluşturur, siparişinizi ' +
          'verir ve hazırlanıp yola çıkışını anlık takip edersiniz.',
      },
      {
        heading: 'Nasıl çalışır?',
        body:
          'Siparişiniz doğrudan restorana iletilir. Yemeği restoran hazırlar ve kendi kuryesiyle ' +
          'adresinize teslim eder. Ödemeyi kapıda nakit ya da kartla, online ödeme açıldığında ise ' +
          'kartınızla güvenli ödeme altyapısı üzerinden yapabilirsiniz.',
      },
      { heading: 'İşletme bilgileri', body: companyBlock() },
    ],
  },
  {
    slug: 'iletisim',
    linkLabel: 'İletişim',
    title: 'İletişim',
    draftNotice: null,
    sections: [
      {
        heading: 'Bize ulaşın',
        body:
          companyBlock(),
      },
      {
        heading: 'Sipariş ile ilgili sorunlar',
        body:
          'Süren bir siparişle ilgili sorununuz için önce sipariş takip ekranındaki “Restoranı ara” ' +
          've “Kuryeyi ara” butonlarını kullanabilirsiniz. Çözülemeyen konular için yukarıdaki ' +
          'iletişim bilgilerinden bize ulaşın; talebiniz en geç 3 iş günü içinde yanıtlanır.',
      },
    ],
  },
  {
    slug: 'mesafeli-satis-sozlesmesi',
    linkLabel: 'Mesafeli Satış Sözleşmesi',
    title: 'Mesafeli Satış Sözleşmesi',
    draftNotice: null,
    sections: [
      {
        heading: '1. Taraflar',
        body:
          'SATICI: Siparişin verildiği restoran. Restoranın unvanı, adresi ve iletişim bilgileri sipariş ' +
          'ekranında ve sipariş özetinde gösterilir.\n' +
          `ARACI HİZMET SAĞLAYICI: ${companyLine()}.\n` +
          'ALICI: Siparişi veren ve sipariş sırasında adı, telefonu ve teslimat adresini bildiren kişi.',
      },
      {
        heading: '2. Konu',
        body:
          'Bu sözleşme, ALICI’nın ÜFF web sitesi veya mobil uygulaması üzerinden SATICI’dan elektronik ' +
          'ortamda sipariş verdiği yiyecek ve içeceklerin satışı ve teslimi ile ilgili olarak 6502 sayılı ' +
          'Tüketicinin Korunması Hakkında Kanun ve Mesafeli Sözleşmeler Yönetmeliği uyarınca tarafların hak ' +
          've yükümlülüklerini düzenler. ÜFF, SATICI ile ALICI arasında aracılık eden elektronik ticaret ' +
          'aracı hizmet sağlayıcıdır; ürünlerin satıcısı değildir.',
      },
      {
        heading: '3. Ürün, fiyat ve ödeme',
        body:
          'Siparişe konu ürünlerin adı, adedi, KDV dahil birim ve toplam fiyatları, teslimat ücreti ve ' +
          'ödeme yöntemi sipariş onayından önce sepet ekranında gösterilir ve sipariş özetinde yer alır. ' +
          'Ödeme kapıda nakit, kapıda kart ya da (sunulduğunda) online kart ile yapılır. Online kart ' +
          'ödemeleri lisanslı ödeme kuruluşu altyapısı üzerinden alınır; kart bilgileri ÜFF tarafından saklanmaz.',
      },
      {
        heading: '4. Teslimat',
        body:
          'Ürünler, SATICI tarafından ALICI’nın bildirdiği teslimat adresine, sipariş ekranında gösterilen ' +
          'tahmini süre içinde teslim edilir. Teslimat yalnızca restoranın hizmet verdiği mahallelere yapılır. ' +
          'Hava, trafik veya yoğunluk gibi nedenlerle gecikme olabilir; ALICI sipariş takip ekranından bilgilendirilir.',
      },
      {
        heading: '5. Cayma hakkı',
        body:
          'Mesafeli Sözleşmeler Yönetmeliği’nin 15. maddesinin (c) ve (ç) bentleri uyarınca, çabuk bozulabilen ' +
          'veya son kullanma tarihi geçebilecek mallar ile ALICI’nın istekleri doğrultusunda hazırlanan ' +
          'mallarda cayma hakkı kullanılamaz. Hazır yemek siparişleri bu kapsamdadır. ALICI’nın iptal ' +
          've iade hakları “Teslimat ve İade Şartları” sayfasında açıklanmıştır.',
      },
      {
        heading: '6. Ayıplı ürün',
        body:
          'Teslim edilen ürün eksik, hatalı veya ayıplı ise ALICI durumu teslimden sonra en kısa sürede ' +
          'SATICI’ya veya ÜFF’e bildirir. Haklı bulunan durumlarda ürün yeniden gönderilir ya da ilgili ' +
          'tutar iade edilir.',
      },
      {
        heading: '7. Uyuşmazlıklar',
        body:
          'Bu sözleşmeden doğan uyuşmazlıklarda, Ticaret Bakanlığınca her yıl ilan edilen parasal sınırlar ' +
          'dâhilinde ALICI’nın yerleşim yerindeki veya işlemin yapıldığı yerdeki Tüketici Hakem Heyetleri, ' +
          'bu sınırları aşan durumlarda Tüketici Mahkemeleri yetkilidir.',
      },
      {
        heading: '8. Yürürlük',
        body:
          'ALICI, siparişi onaylamadan önce bu sözleşmeyi ve ön bilgilendirme bilgilerini okuduğunu ' +
          've kabul ettiğini beyan eder. Sözleşme, siparişin onaylanmasıyla kurulur.',
      },
    ],
  },
  {
    slug: 'iptal-ve-iade',
    linkLabel: 'Teslimat ve İade Şartları',
    title: 'Teslimat, İptal ve İade Şartları',
    draftNotice: null,
    sections: [
      {
        heading: 'Teslimat bölgesi',
        body:
          'ÜFF üzerinden verilen siparişler Isparta’da, siparişin verildiği restoranın hizmet verdiği ' +
          'mahallelere teslim edilir. Restoranın teslimat yaptığı mahalleler restoran sayfasında gösterilir; ' +
          'adresiniz bu mahallelerin dışındaysa sipariş verilemez.',
      },
      {
        heading: 'Teslimat süresi',
        body:
          'Yemekler sıcak tüketilmek üzere hazırlandığı için siparişler aynı gün, restoran sayfasında ve ' +
          'sepet ekranında gösterilen tahmini süre içinde (genellikle 20-60 dakika) teslim edilir. ' +
          'Hava, trafik veya yoğunluk nedeniyle gecikme olabilir. Siparişinizin hazırlanma ve yola çıkış ' +
          'durumunu sipariş takip ekranından anlık izleyebilirsiniz.',
      },
      {
        heading: 'Teslimatı kim yapar?',
        body:
          'Ürünler, siparişin verildiği restoranın kendi kuryesi tarafından, sipariş sırasında bildirdiğiniz ' +
          'adrese elden teslim edilir. Kargo ile gönderim yapılmaz.',
      },
      {
        heading: 'Teslimat ücreti ve en az sipariş tutarı',
        body:
          'Teslimat ücreti ve en az sipariş tutarı restorana göre değişir; siparişi onaylamadan önce ' +
          'restoran sayfasında ve sepet özetinde KDV dahil olarak gösterilir. Gösterilen tutarın dışında ' +
          'ek bir ücret alınmaz.',
      },
      {
        heading: 'Teslim edilemeyen siparişler',
        body:
          'Kurye adreste size ulaşamazsa sipariş ekranındaki telefon numaranızdan aranırsınız. Size ' +
          'ulaşılamaması veya adresin hatalı olması nedeniyle teslim edilemeyen siparişlerde, hazırlanan ' +
          'yemekler çabuk bozulabilen ürünler olduğundan iade yapılamayabilir. Restorandan veya ÜFF’ten ' +
          'kaynaklanan nedenlerle teslim edilemeyen siparişlerde ödediğiniz tutarın tamamı iade edilir.',
      },
      {
        heading: 'Siparişi iptal etme',
        body:
          'Siparişinizi verdikten sonraki ilk 3 dakika içinde (online ödemede ödemenin alındığı andan ' +
          'itibaren), kurye yola çıkmadıysa sipariş ekranından ücretsiz olarak iptal edebilirsiniz. ' +
          '3 dakika geçtikten sonra yemek hazırlanmaya başladığı için iptal yalnızca restoranın ' +
          'kabulüyle mümkündür; bunun için sipariş ekranındaki “Restoranı ara” butonunu kullanın.',
      },
      {
        heading: 'Restoranın iptal etmesi',
        body:
          'Restoran siparişi kabul edemezse (ürün tükenmesi, yoğunluk, teslimat bölgesi dışı vb.) sipariş ' +
          'iptal edilir ve size bildirim gönderilir. Online ödenmiş siparişlerde ödeme tutarının tamamı iade edilir.',
      },
      {
        heading: 'Cayma hakkı',
        body:
          'Hazır yemekler çabuk bozulabilen ve kişiye özel hazırlanan ürünler olduğundan, Mesafeli ' +
          'Sözleşmeler Yönetmeliği m.15 uyarınca teslimden sonra cayma hakkı bulunmamaktadır.',
      },
      {
        heading: 'Eksik, hatalı veya bozuk ürün',
        body:
          'Siparişinizde eksik, yanlış ya da bozuk ürün varsa teslimattan sonra en geç 24 saat içinde ' +
          `restorana veya bize (${contactLine()}) fotoğrafla birlikte bildirin. İnceleme sonucunda ` +
          'haklı bulunan durumlarda eksik ürün yeniden gönderilir ya da ilgili tutar iade edilir.',
      },
      {
        heading: 'İade nasıl yapılır?',
        body:
          'Online kartla ödenen siparişlerde iadeyi ödemenin yapıldığı karta ya da, tercih ederseniz, ' +
          'ÜFF Cüzdan’a ÜFFpara olarak (1 ÜFFpara = 1 TL, hemen) alabilirsiniz. Tercih 12 saat içinde ' +
          'yapılmazsa iade karta yapılır. Karta iade tutarının hesabınıza yansıma süresi bankanıza ' +
          'bağlı olarak 2-10 iş günüdür. Kapıda nakit ödenen siparişlerde iade, restoran tarafından ' +
          'nakit veya banka havalesiyle yapılır. ÜFFpara ile ödenen kısım cüzdanınıza geri yüklenir.',
      },
    ],
  },
  {
    slug: 'gizlilik-ve-kvkk',
    linkLabel: 'Gizlilik Sözleşmesi ve KVKK',
    title: KVKK_TEXT.title,
    draftNotice: null,
    sections: [
      ...KVKK_TEXT.sections,
      {
        heading: 'Çerezler ve tarayıcı depolama',
        body:
          'Web sitemiz reklam veya takip çerezi kullanmaz. Sepetiniz, seçtiğiniz mahalle ve oturumunuz ' +
          'yalnızca tarayıcınızın yerel depolamasında (localStorage) tutulur ve sitenin çalışması için gereklidir.',
      },
      {
        heading: 'Kart bilgileri',
        body:
          'Online ödemede kart bilgileriniz doğrudan lisanslı ödeme kuruluşuna iletilir; ÜFF kart ' +
          'numaranızı, son kullanma tarihini veya güvenlik kodunu görmez ve saklamaz.',
      },
      {
        heading: 'Mobil uygulama izinleri',
        body:
          'ÜFF mobil uygulaması yalnızca, izin verirseniz, sipariş durumu bildirimleri göndermek için ' +
          'bildirim iznini kullanır. Konumunuza, kameranıza, fotoğraflarınıza veya rehberinize erişmez. ' +
          'Uygulamada reklam veya üçüncü taraf takip aracı bulunmaz; verileriniz reklam amacıyla ' +
          'kullanılmaz ve satılmaz.',
      },
      {
        heading: 'Hesabınızı silme',
        body:
          'Hesabınızı istediğiniz zaman uygulamada Hesabım > Kullanıcı bilgileri > Hesabı sil adımından kalıcı ' +
          'olarak silebilirsiniz. Ayrıntılar: /hesap-silme',
      },
    ],
  },
  {
    slug: 'destek',
    linkLabel: 'Destek',
    title: 'ÜFF Destek',
    draftNotice: null,
    sections: [
      {
        heading: 'Bize ulaşın',
        body:
          [c.email && `E-posta: ${c.email}`, c.phone && `Telefon: ${c.phone}`].filter(Boolean).join('\n') +
          '\nTalepleriniz en geç 3 iş günü içinde yanıtlanır.',
      },
      {
        heading: 'Uygulama içinden destek',
        body:
          'Uygulamada Hesabım > Yardım ve şikayet merkezi bölümünden siparişinizle ilgili sorun ' +
          'bildirebilir, sık sorulan sorulara bakabilirsiniz. Süren bir sipariş için sipariş takip ' +
          'ekranındaki “Restoranı ara” ve “Kuryeyi ara” butonlarını kullanabilirsiniz.',
      },
      {
        heading: 'Sık sorulanlar',
        body:
          'Siparişimi nasıl iptal ederim? Restoran siparişi onaylamadan önce Siparişlerim ekranından ' +
          'iptal edebilirsiniz.\n\n' +
          'Ödeme yöntemleri nelerdir? Kapıda nakit, kapıda kart ve (açık olduğunda) online kart.\n\n' +
          'İade ne zaman yapılır? Ayrıntılar Teslimat ve İade Şartları sayfasındadır: /iptal-ve-iade\n\n' +
          'Şifremi unuttum: Giriş ekranındaki “Şifremi unuttum” bağlantısını kullanın.\n\n' +
          'Hesabımı nasıl silerim? Hesabım > Kullanıcı bilgileri > Hesabı sil. Ayrıntılar: /hesap-silme',
      },
    ],
  },
  {
    slug: 'hesap-silme',
    linkLabel: 'Hesap silme',
    title: 'Hesabınızı silme',
    draftNotice: null,
    sections: [
      {
        heading: 'Uygulamadan silme',
        body:
          'ÜFF uygulamasında Hesabım > Kullanıcı bilgileri > Hesabı sil adımına gidin, şifrenizi yazın ve ' +
          'onaylayın. Hesabınız hemen silinir ve tüm cihazlardaki oturumlarınız kapanır.',
      },
      {
        heading: 'Uygulamaya erişemiyorsanız',
        body:
          `Kayıtlı telefon numaranızla ${c.email} adresine “Hesabımı silin” konulu bir e-posta ` +
          'gönderin. Kimliğinizi doğruladıktan sonra hesabınız en geç 30 gün içinde silinir.',
      },
      {
        heading: 'Silinen ve saklanan bilgiler',
        body:
          'Silinenler: adınız, telefonunuz, e-postanız, şifreniz, kayıtlı adresleriniz, ödeme ' +
          'kuruluşunda saklanan kartlarınız, bildirim kayıtlarınız, giriş geçmişiniz, destek ' +
          'talepleriniz ve ÜFF Cüzdan bakiyeniz.\n\n' +
          'Saklananlar: geçmiş siparişlerin tutar, tarih ve restoran bilgileri, vergi ve ticaret ' +
          'mevzuatının öngördüğü süre (en fazla 10 yıl) boyunca, sizinle ilişkilendirilebilecek ' +
          'kişisel bilgiler (ad, telefon, adres, not) çıkarılarak saklanır.\n\n' +
          'Kampanyaların kötüye kullanılmasını önlemek için telefon numaranızın ve e-postanızın ' +
          'geri çevrilemez bir özeti (şifrelenmiş iz) saklanır; numaranız ya da e-postanız düz ' +
          'olarak saklanmaz. Aynı telefon veya e-postayla yeniden hesap açabilirsiniz, ancak yeni ' +
          'hesap kampanyalardan ve ücretsiz teslimattan yararlanamaz.',
      },
    ],
  },
];

/** Kısa adresler: /gizlilik → gizlilik-ve-kvkk (App Store gizlilik politikası bağlantısı) */
export const LEGAL_ALIASES: Record<string, string> = {
  gizlilik: 'gizlilik-ve-kvkk',
  'gizlilik-politikasi': 'gizlilik-ve-kvkk',
  kvkk: 'gizlilik-ve-kvkk',
  'gizlilik-sozlesmesi': 'gizlilik-ve-kvkk',
  'teslimat-ve-iade': 'iptal-ve-iade',
  teslimat: 'iptal-ve-iade',
};

export const legalPage = (slug: string) => LEGAL_PAGES.find((p) => p.slug === slug);
