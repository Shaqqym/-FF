import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PAYMENT_PROVIDER } from './payment-provider.js';
import { IyzicoProvider } from './providers/iyzico.provider.js';
import { PaytrProvider } from './providers/paytr.provider.js';

@Module({
  providers: [
    {
      provide: PAYMENT_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        config.get('PAYMENT_PROVIDER') === 'IYZICO'
          ? new IyzicoProvider()
          : new PaytrProvider(),
    },
  ],
  exports: [PAYMENT_PROVIDER],
})
export class PaymentsModule {}
