import { Global, Module } from '@nestjs/common';
import { ReferralController } from './referral.controller.js';
import { ReferralService } from './referral.service.js';

/** Arkadaşını davet et (referans kodu, davet ödülü) */
@Global()
@Module({
  controllers: [ReferralController],
  providers: [ReferralService],
  exports: [ReferralService],
})
export class ReferralModule {}
