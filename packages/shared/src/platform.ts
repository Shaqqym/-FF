/**
 * Platform geneli ayarlar (yönetim panelinden), kayıtlı adresler, bildirimler,
 * şifre sıfırlama ve yardım merkezi tipleri.
 */
import type { Kurus } from './money.js';
import type { PackageSize } from './growth.js';

// ---------- Platform ayarları ----------

export interface PlatformSettingsDto {
  /**
   * Teslimat ücreti kampanyası: açıkken hiçbir siparişte teslimat ücreti
   * alınmaz, müşteriye "Ücretsiz teslimat" kampanyası olarak gösterilir.
   */
  freeDelivery: boolean;
  /** Sürpriz paket boylarına göre en yüksek paket fiyatı (kuruş) */
  packageMaxPrices: Record<PackageSize, Kurus>;
}

export type PlatformSettingsInput = Partial<PlatformSettingsDto>;

export const FREE_DELIVERY_CAMPAIGN_TITLE = 'Teslimat ücretsiz';

// ---------- Kayıtlı adresler ----------

export interface AddressDto {
  id: string;
  /** "Ev", "İş" gibi */
  label: string;
  /** Teslimat mahallesi (DELIVERY_AREA_GROUPS içinden) */
  area: string;
  /** Açık adres (sokak, bina, daire, tarif) */
  address: string;
}

export interface AddressInput {
  label: string;
  area: string;
  address: string;
}

export const ADDRESS_LABELS = ['Ev', 'İş', 'Okul', 'Diğer'] as const;
export const MAX_SAVED_ADDRESSES = 10;

// ---------- Bildirimler ----------

export interface PushTokenRequest {
  /** ExponentPushToken[...] */
  token: string;
  platform?: 'android' | 'ios' | 'web';
}

/** Bildirime dokununca uygulamanın açacağı yer */
export type PushData =
  | { type: 'order'; orderId: string }
  | { type: 'package'; restaurantId: string }
  | { type: 'support'; ticketId: string }
  | { type: 'wallet' };

// ---------- Şifre sıfırlama ----------

export interface ForgotPasswordRequest {
  /** Müşteri: cep telefonu. Restoran: e-posta ya da yetkili cep telefonu. */
  login: string;
  account: 'customer' | 'restaurant';
}

export interface ForgotPasswordResponse {
  ok: true;
  /** SMS: kod telefona gönderildi. SUPPORT: SMS altyapısı yok, ÜFF ekibi arayıp kodu iletir. */
  channel: 'SMS' | 'SUPPORT';
  message: string;
  /** Kodun geçerlilik süresi (dakika) */
  expiresInMinutes: number;
}

export interface ResetPasswordRequest {
  login: string;
  account: 'customer' | 'restaurant';
  code: string;
  newPassword: string;
}

export const RESET_CODE_LENGTH = 6;
export const RESET_CODE_TTL_MINUTES = 15;

/** Yönetim panelinde: SMS yokken bekleyen şifre sıfırlama talepleri */
export interface AdminPasswordResetDto {
  id: string;
  account: 'customer' | 'restaurant';
  name: string | null;
  phone: string;
  restaurantName: string | null;
  code: string | null;
  createdAt: string;
  expiresAt: string;
}

// ---------- Yardım merkezi ----------

export type SupportCategory =
  | 'LATE'
  | 'MISSING_ITEM'
  | 'QUALITY'
  | 'PAYMENT'
  | 'COURIER'
  | 'RESTAURANT'
  | 'ACCOUNT'
  | 'APP'
  | 'SUGGESTION'
  | 'OTHER';

export const SUPPORT_CATEGORY_LABELS_TR: Record<SupportCategory, string> = {
  LATE: 'Siparişim gecikti',
  MISSING_ITEM: 'Eksik ya da yanlış ürün',
  QUALITY: 'Yemeğin kalitesi',
  PAYMENT: 'Ödeme ve iade',
  COURIER: 'Kurye ile ilgili',
  RESTAURANT: 'Restoran şikayeti',
  ACCOUNT: 'Hesap ve şifre',
  APP: 'Uygulama hatası',
  SUGGESTION: 'Öneri ve istek',
  OTHER: 'Diğer',
};

export type SupportStatus = 'OPEN' | 'ANSWERED' | 'CLOSED';

export const SUPPORT_STATUS_LABELS_TR: Record<SupportStatus, string> = {
  OPEN: 'Yanıt bekliyor',
  ANSWERED: 'Yanıtlandı',
  CLOSED: 'Kapandı',
};

export interface SupportTicketInput {
  category: SupportCategory;
  message: string;
  orderId?: string | null;
}

export interface SupportTicketDto {
  id: string;
  code: string;
  category: SupportCategory;
  status: SupportStatus;
  message: string;
  reply: string | null;
  repliedAt: string | null;
  createdAt: string;
  order: { id: string; code: string; restaurantName: string } | null;
  /** Yönetim panelinde */
  customer?: { id: string; name: string | null; phone: string };
}

/** Yardım merkezinde sık sorulan sorular */
export const HELP_FAQ: { q: string; a: string }[] = [
  {
    q: 'Siparişimi iptal edebilir miyim?',
    a: 'Siparişini verdikten sonraki ilk 3 dakika içinde, sipariş ekranındaki "Siparişi iptal et" ile iptal edebilirsin. 3 dakikadan sonra iptal için restoranı aramalısın.',
  },
  {
    q: 'Online ödediğim siparişin iadesi nereye yapılır?',
    a: 'İptal ya da red olursa ödediğin tutar her zaman ödeme yaptığın kartına iade edilir. Hesabına geçmesi bankana göre birkaç iş günü sürebilir.',
  },
  {
    q: 'ÜFFpara nedir, nasıl kazanırım?',
    a: 'Her teslim edilen siparişten sonra rastgele bir oyun açılır. Kazanırsan 10 ÜFFpara puanlarına eklenir. 100 ÜFFpara olunca siparişinde indirim olarak kullanabilirsin (1 ÜFFpara = 1 TL indirim). ÜFFpara bir ödül puanıdır; satın alınamaz ve nakde çevrilemez.',
  },
  {
    q: 'Sürpriz paket nedir?',
    a: 'Restoranların gün sonunda kalan lezzetleri, çok indirimli. Küçük paket 1 porsiyon, orta paket 2-3 porsiyon, büyük paket 4 ve üzeri porsiyon. İçerik restorana göre değişir.',
  },
  {
    q: 'Siparişim gecikti, ne yapmalıyım?',
    a: 'Sipariş ekranından restoranı ya da kuryeyi arayabilirsin. Çözülmezse aşağıdan talep oluştur, ekibimiz ilgilensin.',
  },
  {
    q: 'Şifremi unuttum.',
    a: 'Giriş ekranındaki "Şifremi unuttum" ile telefonuna gelen kodla yeni şifre belirleyebilirsin.',
  },
];
