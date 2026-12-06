import { NotImplementedException } from '@nestjs/common';
import type { PaymentProvider, StartPaymentInput, StartPaymentResult } from '../payment-provider.js';

export class PaytrProvider implements PaymentProvider {
  readonly name = 'PAYTR' as const;

  startPayment(_input: StartPaymentInput): Promise<StartPaymentResult> {
    throw new NotImplementedException('PayTR pazaryeri entegrasyonu henüz yazılmadı');
  }
}
