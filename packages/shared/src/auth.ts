/**
 * Restoran paneli (ÜFF'LETEN) kayıt ve giriş tipleri.
 */
import type { RestaurantSummary } from "./api.js";

/** Kayıt ekranında gösterilen komisyon ve sözleşme şartları */
export interface RestaurantTerms {
  /** Kayıtta geri gönderilir; restoran hangi sürümü kabul ettiyse o saklanır */
  version: string;
  /** Sipariş başına komisyon yüzdesi, ör. 10 = %10 */
  commissionPercent: number;
  title: string;
  sections: { heading: string; body: string }[];
}

export interface RestaurantSignupRequest {
  ownerName: string;
  /** Yetkilinin cep telefonu (05XXXXXXXXX) */
  ownerPhone: string;
  email: string;
  password: string;
  restaurantName: string;
  address: string;
  /** Müşteriye ve fişe yazılacak restoran telefonu (isteğe bağlı) */
  restaurantPhone?: string | null;
  cuisines?: string[];
  /** Şartlar kabul edilmeden kayıt yapılamaz */
  acceptTerms: boolean;
  termsVersion: string;
}

export interface RestaurantLoginRequest {
  /** E-posta ya da cep telefonu */
  login: string;
  password: string;
}

export interface RestaurantOwnerDto {
  id: string;
  name: string | null;
  email: string | null;
  phone: string;
}

/** Hesabın yönettiği restoranlardan biri (restoran değiştirici için) */
export interface OwnedRestaurantDto {
  id: string;
  name: string;
  address: string;
  isOpen: boolean;
  /** ÜFF yönetimi askıya aldıysa */
  suspended: boolean;
}

/**
 * Aynı hesaba (aynı e-posta/telefon) yeni restoran ekleme.
 * Sahip bilgileri ve şifre hesaptan gelir.
 */
export interface AddRestaurantRequest {
  restaurantName: string;
  address: string;
  restaurantPhone?: string | null;
  cuisines?: string[];
  acceptTerms: boolean;
  termsVersion: string;
}

export interface RestaurantSessionDto {
  owner: RestaurantOwnerDto;
  /** Panelde şu an açık olan restoran */
  restaurant: RestaurantSummary;
  /** Hesabın yönettiği tüm restoranlar (en az biri: açık olan) */
  restaurants: OwnedRestaurantDto[];
  /** Kayıtta kabul edilen komisyon yüzdesi */
  commissionPercent: number | null;
  /** ÜFF yönetimi restoranı askıya aldıysa: müşteriler göremez, sipariş gelmez */
  suspension?: { at: string; reason: string | null } | null;
}

export interface RestaurantAuthResponse extends RestaurantSessionDto {
  /** Panel bu token'ı `Authorization: Bearer <token>` olarak gönderir */
  token: string;
}

export const PASSWORD_MIN_LENGTH = 8;

/** Panelden şifre değiştirme (giriş yapmışken) */
/** Müşteri hesabını siler (Hesabım > Kullanıcı bilgileri); güvenlik için şifre istenir */
export interface DeleteAccountRequest {
  password: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

/**
 * Restoran paneli Kazançlar kilidi. Kazançlar sayfası panel şifresi tekrar
 * girilince kısa süreliğine açılır. unlockedUntil null: kilitli.
 */
export interface EarningsAccessDto {
  unlockedUntil: string | null;
}

/** Kazançlar kilitliyken API'nin döndüğü hata mesajı (403) */
export const EARNINGS_LOCKED_MESSAGE = 'Kazançları görmek için şifrenizi girin';

/**
 * Müşteri uygulaması hesabı: telefon + şifre.
 * SMS doğrulaması eklenene kadar telefon numarası doğrulanmaz.
 */
export interface CustomerSignupRequest {
  name: string;
  /** 05XXXXXXXXX */
  phone: string;
  password: string;
  /** E-posta (yeni uygulama sürümlerinde zorunlu; eski sürümler göndermez) */
  email?: string;
  /** KVKK aydınlatma metni onayı (yeni sürümlerde zorunlu) */
  acceptKvkk?: boolean;
  kvkkVersion?: string;
  /** Davet eden arkadaşın referans kodu (isteğe bağlı) */
  referralCode?: string;
}

export interface CustomerLoginRequest {
  phone: string;
  password: string;
}

export interface CustomerDto {
  id: string;
  name: string | null;
  phone: string;
  email: string | null;
  /** Onaylanan KVKK metni sürümü; KVKK_VERSION'dan farklıysa yeniden onay istenir */
  kvkkVersion: string | null;
  kvkkAcceptedAt: string | null;
  /** Hesap açılış tarihi */
  createdAt?: string;
  /**
   * Daha önce silinmiş bir hesabın telefonu / e-postasıyla açıldı:
   * kampanya indirimleri ve ücretsiz teslimat uygulanmaz.
   */
  campaignsBlocked?: boolean;
  /** Duyuru tercihleri (eski sunucularda gelmeyebilir) */
  preferences?: CustomerPreferences;
}

/** Müşterinin duyuru / iletişim tercihleri */
export interface CustomerPreferences {
  /** Sürpriz paket ve kampanya bildirimleri (push) */
  campaignPush: boolean;
  /** Kampanya ve duyuru e-postaları */
  campaignEmail: boolean;
  /** Kampanya SMS'leri */
  campaignSms: boolean;
}

export const DEFAULT_CUSTOMER_PREFERENCES: CustomerPreferences = {
  campaignPush: true,
  campaignEmail: false,
  campaignSms: false,
};

export interface CustomerEmailChangeRequest {
  email: string;
  /** Güvenlik için mevcut şifre */
  password: string;
}

/** Telefon değişikliği, 1. adım: yeni numara + mevcut şifre */
export interface CustomerPhoneChangeRequest {
  phone: string;
  /** Güvenlik için mevcut şifre */
  password: string;
}

/** Telefon değişikliği, 2. adım: yeni numaraya SMS ile gelen kod */
export interface CustomerPhoneVerifyRequest {
  phone: string;
  code: string;
}

export interface CustomerPhoneChangeResponse {
  /**
   * CODE_SENT: yeni numaraya 6 haneli kod gönderildi, 2. adım bekleniyor.
   * CHANGED: numara değişti (SMS altyapısı kapalıyken şifre yeterli).
   */
  status: 'CODE_SENT' | 'CHANGED';
  phone: string;
  message: string;
  /** CODE_SENT: kodun geçerlilik süresi (dakika) */
  expiresInMinutes?: number;
  /** CHANGED: güncel hesap */
  customer?: CustomerDto;
}

/** Hesaba giriş denemesi (Hesabım > Güvenlik) */
export interface LoginAttemptDto {
  id: string;
  success: boolean;
  /** Başarısızlık nedeni (ör. "Şifre hatalı") */
  reason: string | null;
  ip: string | null;
  /** Cihaz / uygulama (User-Agent'tan kısaltılmış) */
  device: string | null;
  createdAt: string;
}

/** Üst üste bu kadar hatalı denemeden sonra giriş geçici olarak kilitlenir */
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_LOCK_MINUTES = 15;

/** Kayıtlı kart (kart bilgisi ÜFF'te değil, ödeme kuruluşunda saklanır) */
export interface SavedCardDto {
  /** Ödeme kuruluşundaki kart anahtarı (silmek için) */
  token: string;
  alias: string | null;
  /** İlk 6 hane */
  bin: string | null;
  lastFour: string;
  /** VISA, MASTER_CARD, TROY, AMERICAN_EXPRESS */
  association: string | null;
  bankName: string | null;
  /** CREDIT_CARD / DEBIT_CARD */
  type: string | null;
}

export interface SavedCardsResponse {
  /** Online ödeme / kart saklama açık mı */
  available: boolean;
  cards: SavedCardDto[];
}

export interface CustomerAuthResponse {
  /** Uygulama bu token'ı `Authorization: Bearer <token>` olarak gönderir */
  token: string;
  customer: CustomerDto;
}
