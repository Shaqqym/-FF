import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  KVKK_TEXT,
  type CustomerLoginRequest,
  type CustomerSignupRequest,
} from '@uff/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  customerLoginSchema,
  customerSignupSchema,
  customerUpdateSchema,
  kvkkAcceptSchema,
} from './auth.schemas.js';
import { AuthService, type CustomerAuth } from './auth.service.js';
import { CurrentCustomer, CustomerAuthGuard } from './customer-auth.guard.js';
import { bearerToken } from './restaurant-auth.guard.js';

/** Müşteri uygulaması: kayıt, giriş, profil, çıkış. */
@Controller('auth/customer')
export class CustomerAuthController {
  constructor(private readonly auth: AuthService) {}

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
  ) {
    return this.auth.customerLogin(body);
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
