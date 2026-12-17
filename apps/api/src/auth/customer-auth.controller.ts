import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Ip,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  KVKK_TEXT,
  type ChangePasswordRequest,
  type CustomerEmailChangeRequest,
  type CustomerLoginRequest,
  type CustomerPhoneChangeRequest,
  type CustomerPhoneVerifyRequest,
  type CustomerPreferences,
  type CustomerSignupRequest,
} from '@uff/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  changePasswordSchema,
  customerEmailSchema,
  customerLoginSchema,
  customerPhoneSchema,
  customerPhoneVerifySchema,
  customerPreferencesSchema,
  customerSignupSchema,
  customerUpdateSchema,
  kvkkAcceptSchema,
} from './auth.schemas.js';
import { AuthService, type CustomerAuth } from './auth.service.js';
import { PhoneChangeService } from './phone-change.service.js';
import { CurrentCustomer, CustomerAuthGuard } from './customer-auth.guard.js';
import { bearerToken } from './restaurant-auth.guard.js';

/** Müşteri uygulaması: kayıt, giriş, profil, çıkış. */
@Controller('auth/customer')
export class CustomerAuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly phoneChange: PhoneChangeService,
  ) {}

  @Post('signup')
  signup(
    @Body(new ZodValidationPipe(customerSignupSchema))
    body: CustomerSignupRequest,
  ) {
    return this.auth.customerSignup(body);
  }

  @Post('login')
  @HttpCode(200)
  login(
    @Body(new ZodValidationPipe(customerLoginSchema))
    body: CustomerLoginRequest,
    @Ip() ip: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    return this.auth.customerLogin(body, { ip, userAgent });
  }

  @Get('me')
  @UseGuards(CustomerAuthGuard)
  me(@CurrentCustomer() auth: CustomerAuth) {
    return this.auth.customer(auth.userId);
  }

  @Patch('me')
  @UseGuards(CustomerAuthGuard)
  update(
    @CurrentCustomer() auth: CustomerAuth,
    @Body(new ZodValidationPipe(customerUpdateSchema)) body: { name: string },
  ) {
    return this.auth.updateCustomerName(auth.userId, body.name);
  }

  /** E-posta değişikliği (mevcut şifreyle) */
  @Post('email')
  @HttpCode(200)
  @UseGuards(CustomerAuthGuard)
  changeEmail(
    @CurrentCustomer() auth: CustomerAuth,
    @Body(new ZodValidationPipe(customerEmailSchema))
    body: CustomerEmailChangeRequest,
  ) {
    return this.auth.changeCustomerEmail(auth.userId, body);
  }

  /**
   * Telefon değişikliği: mevcut şifreyle başlar. SMS açıksa yeni numaraya kod
   * gider (CODE_SENT), değilse numara hemen değişir (CHANGED).
   */
  @Post('phone')
  @HttpCode(200)
  @UseGuards(CustomerAuthGuard)
  changePhone(
    @CurrentCustomer() auth: CustomerAuth,
    @Body(new ZodValidationPipe(customerPhoneSchema))
    body: CustomerPhoneChangeRequest,
  ) {
    return this.phoneChange.start(auth.userId, body);
  }

  /** Telefon değişikliği: yeni numaraya gelen SMS koduyla onay */
  @Post('phone/verify')
  @HttpCode(200)
  @UseGuards(CustomerAuthGuard)
  verifyPhone(
    @CurrentCustomer() auth: CustomerAuth,
    @Body(new ZodValidationPipe(customerPhoneVerifySchema))
    body: CustomerPhoneVerifyRequest,
  ) {
    return this.phoneChange.verify(auth.userId, body);
  }

  /** Şifre değişikliği; diğer cihazlardaki oturumlar kapanır */
  @Post('password')
  @HttpCode(200)
  @UseGuards(CustomerAuthGuard)
  changePassword(
    @CurrentCustomer() auth: CustomerAuth,
    @Body(new ZodValidationPipe(changePasswordSchema))
    body: ChangePasswordRequest,
  ) {
    return this.auth.changeCustomerPassword(auth, body);
  }

  /** Başarılı / başarısız giriş denemeleri */
  @Get('login-history')
  @UseGuards(CustomerAuthGuard)
  loginHistory(@CurrentCustomer() auth: CustomerAuth) {
    return this.auth.loginHistory(auth.userId);
  }

  /** Duyuru tercihleri */
  @Patch('preferences')
  @UseGuards(CustomerAuthGuard)
  preferences(
    @CurrentCustomer() auth: CustomerAuth,
    @Body(new ZodValidationPipe(customerPreferencesSchema))
    body: Partial<CustomerPreferences>,
  ) {
    return this.auth.updateCustomerPreferences(auth.userId, body);
  }

  /** KVKK aydınlatma metni (uygulama gömülü kopyayı da gösterebilir) */
  @Get('kvkk')
  kvkk() {
    return KVKK_TEXT;
  }

  @Post('kvkk')
  @HttpCode(200)
  @UseGuards(CustomerAuthGuard)
  acceptKvkk(
    @CurrentCustomer() auth: CustomerAuth,
    @Body(new ZodValidationPipe(kvkkAcceptSchema)) body: { version: string },
  ) {
    return this.auth.acceptKvkk(auth.userId, body.version);
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Headers('authorization') header?: string) {
    const token = bearerToken(header);
    if (token) await this.auth.logout(token);
    return { ok: true };
  }
}
