/**
 * Online ödeme: lisanslı bir ödeme kuruluşu (şimdilik iyzico) üzerinden,
 * para tek ÜFF üye işyeri hesabında toplanır; restoranlara hakediş ÜFF'ten
 * ödenir. Kart bilgisi ÜFF sunucusuna hiç gelmez (sağlayıcının ödeme sayfası).
 * Ayrıca kapıda ödeme (restoranın kuryesi tahsil eder).
 */
export const PaymentMethod = {
  ONLINE_CARD: 'ONLINE_CARD',
  CASH_ON_DELIVERY: 'CASH_ON_DELIVERY',
  CARD_ON_DELIVERY: 'CARD_ON_DELIVERY',
} as const;

export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

export const PaymentProviderName = {
  PAYTR: 'PAYTR',
  IYZICO: 'IYZICO',
} as const;

export type PaymentProviderName =
  (typeof PaymentProviderName)[keyof typeof PaymentProviderName];

export const PAYMENT_METHOD_LABELS_TR: Record<PaymentMethod, string> = {
  ONLINE_CARD: 'Online kartla öde',
  CASH_ON_DELIVERY: 'Kapıda nakit',
  CARD_ON_DELIVERY: 'Kapıda kartla',
};

/**
 * Kapıda ödeme yöntemleri (her zaman açık). Online kart, sunucuda ödeme
 * sağlayıcısı anahtarları tanımlıysa açılır: GET /api/payments/config.
 */
export const ENABLED_PAYMENT_METHODS: readonly PaymentMethod[] = [
  PaymentMethod.CASH_ON_DELIVERY,
  PaymentMethod.CARD_ON_DELIVERY,
];

/** Sunucunun kabul edebileceği tüm yöntemler (online kart ayrıca kontrol edilir) */
export const ALL_PAYMENT_METHODS: readonly PaymentMethod[] = [
  PaymentMethod.ONLINE_CARD,
  PaymentMethod.CASH_ON_DELIVERY,
  PaymentMethod.CARD_ON_DELIVERY,
];

export const PaymentStatus = {
  /** Kapıda ödeme */
  NONE: 'NONE',
  /** Müşteri kart sayfasında; restoran siparişi henüz görmez */
  AWAITING: 'AWAITING',
  PAID: 'PAID',
  /** Ödeme yapılmadan vazgeçildi ya da süre doldu */
  UNPAID: 'UNPAID',
  REFUNDED: 'REFUNDED',
  /** İade sağlayıcıda başarısız oldu; yönetimin elle ilgilenmesi gerekir */
  REFUND_FAILED: 'REFUND_FAILED',
  /**
   * Restoran iptal etti/reddetti: müşteriye iadeyi kartına mı ÜFF Cüzdan'a mı
   * istediği soruluyor (REFUND_CHOICE_HOURS içinde seçmezse kartına iade edilir).
   */
  REFUND_PENDING: 'REFUND_PENDING',
  /** Müşterinin isteğiyle ÜFF Cüzdan'a ÜFFpara olarak iade edildi */
  WALLET_REFUNDED: 'WALLET_REFUNDED',
} as const;

export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

export const PAYMENT_STATUS_LABELS_TR: Record<PaymentStatus, string> = {
  NONE: 'Kapıda ödeme',
  AWAITING: 'Ödeme bekleniyor',
  PAID: 'Online ödendi',
  UNPAID: 'Ödenmedi',
  REFUNDED: 'İade edildi',
  REFUND_FAILED: 'İade başarısız',
  REFUND_PENDING: 'İade tercihi bekleniyor',
  WALLET_REFUNDED: 'ÜFF Cüzdan\'a iade edildi',
};

/** İade nereye: kartına ya da ÜFF Cüzdan'a (ÜFFpara) */
export type RefundTarget = 'CARD' | 'WALLET';

/** Müşteri bu kadar saat içinde iade tercihini yapmazsa iade kartına yapılır */
export const REFUND_CHOICE_HOURS = 12;

export interface RefundChoiceRequest {
  refundTo: RefundTarget;
}

/** Ödeme sayfasında bu kadar dakika içinde ödenmeyen sipariş iptal edilir */
export const ONLINE_PAYMENT_TIMEOUT_MINUTES = 20;

/** Müşteri uygulamasının ödeme sayfasından dönüş adresi (app.json scheme: uff) */
export const PAYMENT_RETURN_URL = 'uff://odeme';

export interface PaymentConfigDto {
  /** Online kartla ödeme açık mı (sunucuda sağlayıcı anahtarları var mı) */
  onlineCard: boolean;
  /** Sağlayıcı test ortamında mı (gerçek para çekilmez) */
  sandbox: boolean;
}

export interface StartPaymentResponse {
  /** Sağlayıcının ödeme sayfası; uygulama tarayıcıda açar */
  paymentPageUrl: string;
}

/** Siparişin ödeme bilgisi, durumu ile (panellerde gösterilir) */
export function paymentLabelTR(order: {
  paymentMethod: PaymentMethod;
  paymentStatus?: PaymentStatus;
}): string {
  if (order.paymentMethod !== 'ONLINE_CARD')
    return PAYMENT_METHOD_LABELS_TR[order.paymentMethod];
  switch (order.paymentStatus) {
    case 'PAID':
      return '💳 Online ödendi';
    case 'REFUNDED':
      return 'Online · iade edildi';
    case 'REFUND_FAILED':
      return 'Online · iade bekliyor';
    case 'REFUND_PENDING':
      return 'Online · iade tercihi bekleniyor';
    case 'WALLET_REFUNDED':
      return 'Online · ÜFF Cüzdan\'a iade';
    case 'UNPAID':
      return 'Online · ödenmedi';
    case 'AWAITING':
      return 'Online · ödeme bekleniyor';
    default:
      return PAYMENT_METHOD_LABELS_TR.ONLINE_CARD;
  }
}

/** Kurye kapıda para almayacak mı (online ödenmiş) */
export const isPrepaid = (order: { paymentMethod: PaymentMethod; paymentStatus?: PaymentStatus }) =>
  order.paymentMethod === 'ONLINE_CARD' && order.paymentStatus === 'PAID';
