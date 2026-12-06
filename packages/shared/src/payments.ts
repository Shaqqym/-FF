/**
 * Online ödeme: lisanslı bir ödeme kuruluşunun pazaryeri (alt üye işyeri /
 * bölünmüş ödeme) ürünü üzerinden. Para ÜFF hesabında beklemez.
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

/** Şu an kabul edilen ödeme yöntemleri. Online ödeme sağlayıcı seçilince eklenecek. */
export const ENABLED_PAYMENT_METHODS: readonly PaymentMethod[] = [
  PaymentMethod.CASH_ON_DELIVERY,
  PaymentMethod.CARD_ON_DELIVERY,
];
