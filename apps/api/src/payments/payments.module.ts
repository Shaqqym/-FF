import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from './payment-provider.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { IYZICO_SANDBOX_URL, IyzicoProvider } from './providers/iyzico.provider.js';
import { PaytrProvider } from './providers/paytr.provider.js';

/**
 * Ödeme sağlayıcısı ortam değişkenleriyle seçilir:
 *   PAYMENT_PROVIDER=IYZICO (varsayılan)
 *   IYZICO_API_KEY, IYZICO_SECRET_KEY: tanımlı değilse online ödeme kapalı
 *   IYZICO_BASE_URL: test https://sandbox-api.iyzipay.com (varsayılan),
 *                    canlı https://api.iyzipay.com
 */
export function createPaymentProvider(config: ConfigService): PaymentProvider {
  if (config.get<string>('PAYMENT_PROVIDER') === 'PAYTR') return new PaytrProvider();
  const apiKey = config.get<string>('IYZICO_API_KEY')?.trim();
  const secretKey = config.get<string>('IYZICO_SECRET_KEY')?.trim();
  return new IyzicoProvider(
    apiKey && secretKey
      ? {
          apiKey,
          secretKey,
          baseUrl: config.get<string>('IYZICO_BASE_URL')?.trim() || IYZICO_SANDBOX_URL,
          fallbackEmail:
            config.get<string>('IYZICO_BUYER_EMAIL')?.trim() || 'musteri@uff.app',
          identityNumber:
            config.get<string>('IYZICO_IDENTITY_NUMBER')?.trim() || '11111111111',
        }
      : null,
  );
}

@Module({
  imports: [RealtimeModule],
  controllers: [PaymentsController],
  providers: [
    {
      provide: PAYMENT_PROVIDER,
      inject: [ConfigService],
      useFactory: createPaymentProvider,
    },
    PaymentsService,
  ],
  exports: [PaymentsService],
})
export class PaymentsModule {}
