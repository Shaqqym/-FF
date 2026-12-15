import type { Kurus, PaymentProviderName } from '@uff/shared';

/**
 * Ödeme sağlayıcısı arayüzü. Şimdilik iyzico uygulanmıştır; PayTR aynı
 * arayüzle eklenebilir (PAYMENT_PROVIDER=PAYTR). Para tek üye işyeri
 * hesabında toplanır (pazaryeri / bölünmüş ödeme yok).
 *
 * Kart bilgisi ÜFF sunucusuna hiç gelmez: müşteri sağlayıcının ödeme
 * sayfasında öder, sonuç sunucudan sunucuya sorgulanarak doğrulanır.
 */
export interface CheckoutInput {
  /** Siparişin id'si (sağlayıcıda sepet numarası olarak saklanır) */
  orderId: string;
  /** Kullanıcıya görünen kısa sipariş numarası */
  orderCode: string;
  amount: Kurus;
  /** Ödeme bitince sağlayıcının müşteriyi yönlendireceği adres */
  callbackUrl: string;
  buyer: {
    id: string;
    name: string;
    /** 05XXXXXXXXX */
    phone: string;
    email: string | null;
    ip: string;
    registeredAt: Date;
    /** Sağlayıcıdaki kart saklama anahtarı: varsa kayıtlı kartlar gösterilir, yeni kart kaydedilebilir */
    cardUserKey?: string | null;
  };
  address: { city: string; text: string };
  restaurantName: string;
}

export interface CheckoutSession {
  /** Sonucu sorgulamak için sağlayıcı token'ı */
  token: string;
  paymentPageUrl: string;
}

export interface CheckoutResult {
  status: 'SUCCESS' | 'FAILURE' | 'PENDING';
  /** Sağlayıcıdaki ödeme numarası (iade için) */
  paymentId: string | null;
  /** Sağlayıcının bildirdiği sepet numarası (= sipariş id) */
  orderId: string | null;
  /** Kartından çekilen tutar */
  paidAmount: Kurus | null;
  errorMessage: string | null;
  /** Müşteri kartını kaydettiyse sağlayıcının verdiği kart saklama anahtarı */
  cardUserKey?: string | null;
}

/** Sağlayıcıda saklanan kart (yalnızca maskeli bilgiler) */
export interface StoredCard {
  token: string;
  alias: string | null;
  bin: string | null;
  lastFour: string;
  association: string | null;
  bankName: string | null;
  type: string | null;
}

export interface RefundInput {
  paymentId: string;
  amount: Kurus;
  ip: string;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  /** Anahtarlar tanımlı mı (değilse online ödeme kapalı) */
  readonly configured: boolean;
  /** Test (sandbox) ortamı mı */
  readonly sandbox: boolean;
  createCheckout(input: CheckoutInput): Promise<CheckoutSession>;
  retrieveCheckout(token: string): Promise<CheckoutResult>;
  /** Ödemenin tamamını iade eder (aynı gün iptal, sonrası iade) */
  refund(input: RefundInput): Promise<void>;
  /** Kayıtlı kartlar (kart saklama destekleniyorsa) */
  listCards?(cardUserKey: string): Promise<StoredCard[]>;
  deleteCard?(cardUserKey: string, cardToken: string): Promise<void>;
}

export class PaymentProviderError extends Error {}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');
