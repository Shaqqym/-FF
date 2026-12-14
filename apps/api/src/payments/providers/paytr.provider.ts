import type {
  CheckoutResult,
  CheckoutSession,
  PaymentProvider,
} from '../payment-provider.js';
import { PaymentProviderError } from '../payment-provider.js';

/** PayTR henüz yazılmadı; seçilirse online ödeme kapalı görünür. */
export class PaytrProvider implements PaymentProvider {
  readonly name = 'PAYTR' as const;
  readonly configured = false;
  readonly sandbox = false;

  createCheckout(): Promise<CheckoutSession> {
    throw new PaymentProviderError('PayTR entegrasyonu henüz yazılmadı');
  }

  retrieveCheckout(): Promise<CheckoutResult> {
    throw new PaymentProviderError('PayTR entegrasyonu henüz yazılmadı');
  }

  refund(): Promise<void> {
    throw new PaymentProviderError('PayTR entegrasyonu henüz yazılmadı');
  }
}
