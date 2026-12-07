import {
  createParamDecorator,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService, type CustomerAuth } from './auth.service.js';
import { bearerToken } from './restaurant-auth.guard.js';

type AuthedRequest = Request & { customerAuth?: CustomerAuth | null };

/** Müşteri uygulaması uçları: geçerli bir müşteri oturumu ister. */
@Injectable()
export class CustomerAuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const auth = await this.auth.verifyCustomer(
      bearerToken(req.headers.authorization),
    );
    if (!auth)
      throw new UnauthorizedException(
        'Oturumunuz kapandı, lütfen tekrar giriş yapın',
      );
    req.customerAuth = auth;
    return true;
  }
}

/**
 * Giriş isteğe bağlı: token varsa ve geçerliyse müşteri, yoksa null.
 * Geçersiz token ile gelen istek reddedilir (eski oturum sessizce
 * misafire dönüşmesin).
 */
@Injectable()
export class OptionalCustomerAuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const token = bearerToken(req.headers.authorization);
    if (!token) {
      req.customerAuth = null;
      return true;
    }
    const auth = await this.auth.verifyCustomer(token);
    if (!auth)
      throw new UnauthorizedException(
        'Oturumunuz kapandı, lütfen tekrar giriş yapın',
      );
    req.customerAuth = auth;
    return true;
  }
}

/** Guard'ın doğruladığı müşteri (OptionalCustomerAuthGuard ile null olabilir) */
export const CurrentCustomer = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): CustomerAuth | null =>
    ctx.switchToHttp().getRequest<AuthedRequest>().customerAuth ?? null,
);
