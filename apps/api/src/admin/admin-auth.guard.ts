import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { bearerToken } from '../auth/restaurant-auth.guard.js';
import { adminPassword, verifyAdminToken } from './admin-token.js';

export const ADMIN_DISABLED_MESSAGE =
  'Yönetim paneli kapalı: sunucuda ADMIN_PASSWORD (en az 12 karakter) ayarlanmamış';

/** Yönetim paneli uçları: geçerli admin token'ı ister. */
@Injectable()
export class AdminAuthGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const password = adminPassword();
    if (!password)
      throw new ServiceUnavailableException(ADMIN_DISABLED_MESSAGE);
    const req = ctx.switchToHttp().getRequest<Request>();
    if (!verifyAdminToken(bearerToken(req.headers.authorization), password))
      throw new UnauthorizedException(
        'Oturumunuz kapandı, lütfen tekrar giriş yapın',
      );
    return true;
  }
}
