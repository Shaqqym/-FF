import type { RestaurantTerms } from '@uff/shared';

/*
 * ⚠️ GEÇİCİ METİN — gerçek komisyon oranı ve sözleşme metni gelince burayı
 * güncelleyin. Metni değiştirdiğinizde TERMS_VERSION'ı da değiştirin; her
 * restoranın hangi sürümü kabul ettiği veritabanında saklanır.
 *
 * Komisyon oranı koda dokunmadan apps/api/.env içinden de değiştirilebilir:
 *   RESTAURANT_COMMISSION_PERCENT=10
 */
export const TERMS_VERSION = '2026-12-taslak-1';
const DEFAULT_COMMISSION_PERCENT = 10;

export function commissionPercent(): number {
  const raw = process.env.RESTAURANT_COMMISSION_PERCENT;
  const n =
    raw === undefined || raw === '' ? NaN : Number(raw.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 100
    ? n
    : DEFAULT_COMMISSION_PERCENT;
}

const pct = (n: number) => `%${n.toLocaleString('tr-TR')}`;

export function restaurantTerms(): RestaurantTerms {
  const rate = commissionPercent();
  return {
    version: TERMS_VERSION,
    commissionPercent: rate,
    title: "ÜFF'LETEN Restoran Sözleşmesi (taslak)",
    sections: [
      {
        heading: 'Komisyon',
        body: `ÜFF üzerinden gelen ve teslim edilen her siparişin ürün tutarı üzerinden ${pct(rate)} komisyon alınır. Teslimat ücreti komisyona dahil edilmez. İptal edilen ve reddedilen siparişlerden komisyon alınmaz.`,
      },
      {
        heading: 'Ödemeler',
        body: 'Online ödemelerde komisyon düşüldükten sonra kalan tutar restoranın hesabına aktarılır. Kapıda ödemelerde tahsilatı restoran yapar; komisyon dönemsel olarak faturalanır.',
      },
      {
        heading: 'Teslimat',
        body: 'Siparişleri restoran kendi kuryeleriyle teslim eder. Teslimat süresi ve ücreti restoran tarafından panelden belirlenir.',
      },
      {
        heading: 'Menü ve fiyatlar',
        body: 'Restoran menüsündeki ürünlerin, fiyatların ve açıklamaların doğruluğundan sorumludur. Fiyatlar uygulamada ve restoranda aynı olmalıdır.',
      },
      {
        heading: 'Yayın',
        body: 'Kayıt tamamlandığında restoran ÜFF müşteri uygulamasında listelenir. Restoran, sipariş almaya hazır olduğunda panelden "Siparişe aç" ile açılır.',
      },
      {
        heading: 'Fesih',
        body: 'Taraflar sözleşmeyi dilediği zaman yazılı bildirimle sonlandırabilir. Kurallara aykırı davranan restoranın yayını durdurulabilir.',
      },
    ],
  };
}
