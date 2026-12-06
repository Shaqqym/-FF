import type { Kurus, PaymentProviderName } from '@uff/shared';

/**
 * Pazaryeri (alt üye işyeri / bölünmüş ödeme) sağlayıcıları için ortak arayüz.
 * PayTR ve iyzico bu arayüzü uygular; hangisinin seçileceği henüz kesin değil.
 */
export interface StartPaymentInput {
  orderId: string;
  amount: Kurus;
  /** Restoranın sağlayıcıdaki alt üye işyeri anahtarı */
  subMerchantKey: string;
  /** Restorana aktarılacak tutar (komisyon düşülmüş) */
  subMerchantAmount: Kurus;
  customer: { name: string; phone: string; email?: string };
}

export interface StartPaymentResult {
  /** Ödeme formunun/sayfasının adresi veya token'ı */
  checkoutToken: string;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  startPayment(input: StartPaymentInput): Promise<StartPaymentResult>;
}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');
