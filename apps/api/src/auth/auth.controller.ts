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
  AddRestaurantRequest,
  ChangePasswordRequest,
  RestaurantLoginRequest,
  RestaurantSignupRequest,
} from '@uff/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  addRestaurantSchema,
  changePasswordSchema,
  loginSchema,
  signupSchema,
  switchRestaurantSchema,
  unlockEarningsSchema,
} from './auth.schemas.js';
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
    return this.auth.session(auth.userId, auth.restaurantId);
  }

  /** Aynı hesaba (aynı e-posta/telefon) yeni restoran ekler ve ona geçer */
  @Post('restaurants')
  @UseGuards(RestaurantAuthGuard)
  addRestaurant(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Body(new ZodValidationPipe(addRestaurantSchema))
    body: AddRestaurantRequest,
  ) {
    return this.auth.addRestaurant(auth, body);
  }

  /** Şifre değiştirme (mevcut şifre gerekir; diğer oturumlar kapanır) */
  @Post('password')
  @HttpCode(200)
  @UseGuards(RestaurantAuthGuard)
  changePassword(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Body(new ZodValidationPipe(changePasswordSchema))
    body: ChangePasswordRequest,
  ) {
    return this.auth.changePassword(auth, body);
  }

  /** Kazançlar kilidinin durumu */
  @Get('earnings-access')
  @UseGuards(RestaurantAuthGuard)
  earningsAccess(@CurrentRestaurant() auth: RestaurantAuth) {
    return this.auth.earningsAccess(auth);
  }

  /** Kazançlar sayfasını panel şifresiyle kısa süreliğine açar. Gövde: { password } */
  @Post('earnings-access')
  @HttpCode(200)
  @UseGuards(RestaurantAuthGuard)
  unlockEarnings(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Body(new ZodValidationPipe(unlockEarningsSchema))
    body: { password: string },
  ) {
    return this.auth.unlockEarnings(auth, body.password);
  }

  /** Kazançları yeniden kilitler (sayfadan çıkınca) */
  @Post('earnings-access/lock')
  @HttpCode(200)
  @UseGuards(RestaurantAuthGuard)
  lockEarnings(@CurrentRestaurant() auth: RestaurantAuth) {
    return this.auth.lockEarnings(auth);
  }

  /** Paneldeki açık restoranı değiştirir */
  @Post('switch')
  @HttpCode(200)
  @UseGuards(RestaurantAuthGuard)
  switchRestaurant(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Body(new ZodValidationPipe(switchRestaurantSchema))
    body: { restaurantId: string },
  ) {
    return this.auth.switchRestaurant(auth, body.restaurantId);
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Headers('authorization') header?: string) {
    const token = bearerToken(header);
    if (token) await this.auth.logout(token);
    return { ok: true };
  }
}
