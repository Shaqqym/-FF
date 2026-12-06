import { NotImplementedException } from '@nestjs/common';
import type { PaymentProvider, StartPaymentInput, StartPaymentResult } from '../payment-provider.js';

export class IyzicoProvider implements PaymentProvider {
  readonly name = 'IYZICO' as const;

  startPayment(_input: StartPaymentInput): Promise<StartPaymentResult> {
    throw new NotImplementedException('iyzico pazaryeri entegrasyonu henüz yazılmadı');
  }
}
