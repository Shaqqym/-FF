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
export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

/**
 * Müşteri uygulaması hesabı: telefon + şifre.
 * SMS doğrulaması eklenene kadar telefon numarası doğrulanmaz.
 */
export interface CustomerSignupRequest {
  name: string;
  /** 05XXXXXXXXX */
  phone: string;
  password: string;
  /** KVKK aydınlatma metni onayı (yeni sürümlerde zorunlu) */
  acceptKvkk?: boolean;
  kvkkVersion?: string;
}

export interface CustomerLoginRequest {
  phone: string;
  password: string;
}

export interface CustomerDto {
  id: string;
  name: string | null;
  phone: string;
  /** Onaylanan KVKK metni sürümü; KVKK_VERSION'dan farklıysa yeniden onay istenir */
  kvkkVersion: string | null;
  kvkkAcceptedAt: string | null;
}

export interface CustomerAuthResponse {
  /** Uygulama bu token'ı `Authorization: Bearer <token>` olarak gönderir */
  token: string;
  customer: CustomerDto;
}
