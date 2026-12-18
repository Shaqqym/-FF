import {
  createParamDecorator,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { INTEGRATION_KEY_PREFIX } from '@uff/shared';
import type { Request } from 'express';
import { bearerToken } from '../auth/restaurant-auth.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hashApiKey } from './integration-order.js';

/** API anahtarıyla bağlanan programın kimliği */
export interface IntegrationAuth {
  keyId: string;
  restaurantId: string;
  sharePhone: boolean;
}

type AuthedRequest = Request & { integrationAuth?: IntegrationAuth };

const INVALID = 'API anahtarı geçersiz ya da iptal edilmiş';

/**
 * Entegrasyon uçları: X-Api-Key başlığı ya da Authorization: Bearer <anahtar>.
 * Anahtar iptal edildiyse ya da restoran silindiyse erişim kapanır.
 */
@Injectable()
export class IntegrationAuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers['x-api-key'];
    const key =
      (typeof header === 'string' ? header.trim() : null) ||
      bearerToken(req.headers.authorization);
    if (!key || !key.startsWith(INTEGRATION_KEY_PREFIX)) throw new UnauthorizedException(INVALID);
    const row = await this.prisma.integrationKey.findUnique({
      where: { keyHash: hashApiKey(key) },
      select: {
        id: true,
        restaurantId: true,
        sharePhone: true,
        revokedAt: true,
        lastUsedAt: true,
        restaurant: { select: { deletedAt: true } },
      },
    });
    if (!row || row.revokedAt || row.restaurant.deletedAt)
      throw new UnauthorizedException(INVALID);
    // Son kullanım panelde gösterilir; her istekte yazmamak için dakikada bir
    if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000)
      void this.prisma.integrationKey
        .update({ where: { id: row.id }, data: { lastUsedAt: new Date() } })
        .catch(() => undefined);
    req.integrationAuth = {
      keyId: row.id,
      restaurantId: row.restaurantId,
      sharePhone: row.sharePhone,
    };
    return true;
  }
}

export const CurrentIntegration = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): IntegrationAuth => {
    const auth = ctx.switchToHttp().getRequest<AuthedRequest>().integrationAuth;
    if (!auth) throw new UnauthorizedException(INVALID);
    return auth;
  },
);
