import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import type {
  AddressInput,
  ForgotPasswordRequest,
  PushTokenRequest,
  ResetPasswordRequest,
  SupportTicketInput,
} from '@uff/shared';
import type { CustomerAuth } from '../auth/auth.service.js';
import { CurrentCustomer, CustomerAuthGuard } from '../auth/customer-auth.guard.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { CustomerPlatformService } from './customer-platform.service.js';
import { PasswordResetService } from './password-reset.service.js';
import { PushService } from './push.service.js';
import {
  addressSchema,
  forgotSchema,
  pushTokenSchema,
  resetSchema,
  supportSchema,
} from './schemas.js';
import { SettingsService } from './settings.service.js';

/** Açık uçlar: platform ayarları, şifremi unuttum */
@Controller()
export class PublicPlatformController {
  constructor(
    private readonly settings: SettingsService,
    private readonly resets: PasswordResetService,
  ) {}

  /** Uygulama ve panel: ücretsiz teslimat, paket fiyat tavanları */
  @Get('settings')
  get() {
    return this.settings.get();
  }

  @Post('auth/password/forgot')
  @HttpCode(200)
  forgot(@Body(new ZodValidationPipe(forgotSchema)) body: ForgotPasswordRequest) {
    return this.resets.forgot(body);
  }

  @Post('auth/password/reset')
  @HttpCode(200)
  reset(@Body(new ZodValidationPipe(resetSchema)) body: ResetPasswordRequest) {
    return this.resets.reset(body);
  }
}

/** Müşteri: adresler, bildirim kaydı, yardım merkezi */
@Controller('me')
@UseGuards(CustomerAuthGuard)
export class CustomerPlatformController {
  constructor(
    private readonly platform: CustomerPlatformService,
    private readonly push: PushService,
  ) {}

  @Get('addresses')
  addresses(@CurrentCustomer() c: CustomerAuth) {
    return this.platform.addresses(c.userId);
  }

  @Post('addresses')
  addAddress(
    @CurrentCustomer() c: CustomerAuth,
    @Body(new ZodValidationPipe(addressSchema)) body: AddressInput,
  ) {
    return this.platform.addAddress(c.userId, body);
  }

  @Patch('addresses/:id')
  updateAddress(
    @CurrentCustomer() c: CustomerAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addressSchema)) body: AddressInput,
  ) {
    return this.platform.updateAddress(c.userId, id, body);
  }

  @Delete('addresses/:id')
  deleteAddress(@CurrentCustomer() c: CustomerAuth, @Param('id') id: string) {
    return this.platform.deleteAddress(c.userId, id);
  }

  @Post('push-token')
  @HttpCode(200)
  async registerPush(
    @CurrentCustomer() c: CustomerAuth,
    @Body(new ZodValidationPipe(pushTokenSchema)) body: PushTokenRequest,
  ) {
    await this.push.register(c.userId, body.token, body.platform ?? null);
    return { ok: true };
  }

  @Delete('push-token')
  async unregisterPush(@Body(new ZodValidationPipe(pushTokenSchema)) body: PushTokenRequest) {
    await this.push.unregister(body.token);
    return { ok: true };
  }

  @Get('support')
  tickets(@CurrentCustomer() c: CustomerAuth) {
    return this.platform.tickets(c.userId);
  }

  @Post('support')
  createTicket(
    @CurrentCustomer() c: CustomerAuth,
    @Body(new ZodValidationPipe(supportSchema)) body: SupportTicketInput,
  ) {
    return this.platform.createTicket(c.userId, body);
  }
}
