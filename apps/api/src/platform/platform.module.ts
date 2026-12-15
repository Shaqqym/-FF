import { Global, Module } from '@nestjs/common';
import { CustomerPlatformService } from './customer-platform.service.js';
import { PasswordResetService } from './password-reset.service.js';
import { CustomerPlatformController, PublicPlatformController } from './platform.controller.js';
import { PushService } from './push.service.js';
import { SettingsService } from './settings.service.js';
import { SmsService } from './sms.service.js';

/** Platform ayarları, bildirimler, SMS, şifre sıfırlama, adresler, yardım merkezi */
@Global()
@Module({
  controllers: [PublicPlatformController, CustomerPlatformController],
  providers: [SettingsService, PushService, SmsService, PasswordResetService, CustomerPlatformService],
  exports: [SettingsService, PushService, SmsService, PasswordResetService, CustomerPlatformService],
})
export class PlatformModule {}
