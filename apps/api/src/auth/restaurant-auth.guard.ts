import {
  createParamDecorator,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService, type RestaurantAuth } from './auth.service.js';

type AuthedRequest = Request & { restaurantAuth?: RestaurantAuth };

export function bearerToken(header: string | undefined): string | null {
  const m = /^Bearer\s+(.+)$/i.exec(header ?? '');
  return m?.[1]?.trim() || null;
}

/** Restoran paneli uçları: geçerli bir panel oturumu ister. */
@Injectable()
export class RestaurantAuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const auth = await this.auth.verify(bearerToken(req.headers.authorization));
    if (!auth)
      throw new UnauthorizedException(
        'Oturumunuz kapandı, lütfen tekrar giriş yapın',
      );
    req.restaurantAuth = auth;
    return true;
  }
}

/** Guard'ın doğruladığı oturum */
export const CurrentRestaurant = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): RestaurantAuth => {
    const auth = ctx.switchToHttp().getRequest<AuthedRequest>().restaurantAuth;
    if (!auth) throw new UnauthorizedException('Giriş yapmanız gerekiyor');
    return auth;
  },
);

/** Restoran yalnızca kendi kayıtlarına erişebilir. */
export function assertOwnRestaurant(
  auth: RestaurantAuth,
  restaurantId: string,
) {
  if (auth.restaurantId !== restaurantId)
    throw new ForbiddenException('Bu restorana erişim yetkiniz yok');
}
