/**
 * ÜFF'ü işleten işletmenin bilgileri (web sitesi alt bilgisi, yasal sayfalar,
 * KVKK metni). Tek yerden değiştirilir. Boş bırakılan alan sitede hiç gösterilmez.
 *
 * Şahıs işletmesi olduğu için MERSİS ve ticaret sicil numarası yoktur.
 * Kaynak: 2026 yılı vergi levhası.
 */
export const COMPANY_INFO = {
  /** Marka */
  brand: 'ÜFF',
  /** Satıcı / hizmet sağlayıcı: şahıs işletmesi sahibinin adı */
  title: 'AZİZ MAHMUT TANIŞ',
  /** Faaliyet türü (alt bilgide unvanın yanında) */
  kind: 'Şahıs işletmesi',
  address: 'Bahçelievler Mah. 3055 Sk. No: 1 İç Kapı No: 8, Merkez / Isparta',
  taxOffice: 'Kaymakkapı Vergi Dairesi',
  taxNumber: '8200561148',
  /** Şahıs işletmesinde yok, boş kalır */
  mersis: '',
  phone: '0543 231 97 53',
  email: 'destek@uffle.com.tr',
  kep: '',
  website: 'https://uffle.com.tr',
} as const;

const c = COMPANY_INFO;
const has = (v: string) => v.trim().length > 0;

/** "Etiket: değer" satırları, boş alanlar atlanır */
export const companyFields = (): [string, string][] =>
  (
    [
      ['Unvan', `${c.title} (${c.kind})`],
      ['Marka', c.brand],
      ['Adres', c.address],
      ['Vergi dairesi', c.taxOffice],
      ['Vergi no', c.taxNumber],
      ['MERSİS no', c.mersis],
      ['Telefon', c.phone],
      ['E-posta', c.email],
      ['KEP', c.kep],
      ['Web sitesi', c.website],
    ] as [string, string][]
  ).filter(([, v]) => has(v));

/** Tek satırlık işletme künyesi */
export const companyLine = () => companyFields().map(([k, v]) => `${k}: ${v}`).join(', ');

/** Müşterinin ulaşabileceği kanallar ("destek@..., 0 5xx ...") */
export const contactLine = () => [c.email, c.phone].filter(has).join(', ');
