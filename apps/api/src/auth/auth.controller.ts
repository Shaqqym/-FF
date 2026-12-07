import {
  Body,
  Controller,
  Get,
  HttpCode,
  Headers,
  Post,
  UseGuards,
} from '@nestjs/common';
import type {
  RestaurantLoginRequest,
  RestaurantSignupRequest,
} from '@uff/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { loginSchema, signupSchema } from './auth.schemas.js';
import { AuthService, type RestaurantAuth } from './auth.service.js';
import {
  bearerToken,
  CurrentRestaurant,
  RestaurantAuthGuard,
} from './restaurant-auth.guard.js';
import { restaurantTerms } from './restaurant-terms.js';

/** ÜFF'LETEN restoran paneli: kayıt, giriş, oturum. */
@Controller('auth/restaurant')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Kayıt ekranında gösterilecek komisyon ve şartlar */
  @Get('terms')
  terms() {
    return restaurantTerms();
  }

  @Post('signup')
  signup(
    @Body(new ZodValidationPipe(signupSchema)) body: RestaurantSignupRequest,
  ) {
    return this.auth.signup(body);
  }

  @Post('login')
  @HttpCode(200)
  login(
    @Body(new ZodValidationPipe(loginSchema)) body: RestaurantLoginRequest,
  ) {
    return this.auth.login(body);
  }

  @Get('me')
  @UseGuards(RestaurantAuthGuard)
  me(@CurrentRestaurant() auth: RestaurantAuth) {
    return this.auth.session(auth.userId);
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Headers('authorization') header?: string) {
    const token = bearerToken(header);
    if (token) await this.auth.logout(token);
    return { ok: true };
  }
}
