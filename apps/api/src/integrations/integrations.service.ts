import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ACTIVE_ORDER_STATUSES,
  EARNINGS_LOCKED_MESSAGE,
  MAX_INTEGRATION_KEYS,
  addDays,
  periodRange,
  trDateKey,
  type CourierDto,
  type CreatedIntegrationKey,
  type IntegrationEarnings,
  type IntegrationKeyDto,
  type IntegrationKeyInput,
  type IntegrationOrder,
  type IntegrationRestaurant,
  type OrderStatus,
} from '@uff/shared';
import { earningsUnlocked, type RestaurantAuth } from '../auth/auth.service.js';
import { commissionPercent } from '../auth/restaurant-terms.js';
import type { Prisma } from '../generated/prisma/client.js';
import { orderInclude } from '../orders/order-dto.js';
import { OrdersService } from '../orders/orders.service.js';
import { VISIBLE_ORDER } from '../orders/visibility.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RestaurantsService } from '../restaurants/restaurants.service.js';
import type { IntegrationAuth } from './integration-auth.guard.js';
import { IntegrationEventsService, type WebhookResult } from './integration-events.service.js';
import {
  buildIntegrationEarnings,
  generateApiKey,
  generateWebhookSecret,
  hashApiKey,
  previewApiKey,
  toIntegrationOrder,
  webhookUrlProblem,
} from './integration-order.js';

/** Kapanmış siparişler en fazla bu kadar günlük aralıkla sorgulanır */
const MAX_RANGE_DAYS = 31;

const keySelect = {
  id: true,
  name: true,
  keyPreview: true,
  webhookUrl: true,
  sharePhone: true,
  createdAt: true,
  lastUsedAt: true,
  lastWebhookAt: true,
  lastWebhookError: true,
} as const;

type KeyRow = Prisma.IntegrationKeyGetPayload<{ select: typeof keySelect }>;

function keyToDto(k: KeyRow): IntegrationKeyDto {
  return {
    ...k,
    createdAt: k.createdAt.toISOString(),
    lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
    lastWebhookAt: k.lastWebhookAt?.toISOString() ?? null,
  };
}

function checkWebhook(url: string | null | undefined): string | null {
  if (url === undefined || url === null || url.trim() === '') return null;
  const problem = webhookUrlProblem(url.trim());
  if (problem) throw new BadRequestException(problem);
  return url.trim();
}

@Injectable()
export class IntegrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly restaurants: RestaurantsService,
    private readonly events: IntegrationEventsService,
  ) {}

  // ─── Programların kullandığı uçlar (API anahtarı) ───

  async restaurant(auth: IntegrationAuth): Promise<IntegrationRestaurant> {
    const r = await this.prisma.restaurant.findUnique({
      where: { id: auth.restaurantId },
      select: {
        id: true,
        name: true,
        isOpen: true,
        suspendedAt: true,
        prepMinutes: true,
        etaMinutes: true,
        busyExtraMinutes: true,
      },
    });
    if (!r) throw new NotFoundException('Restoran bulunamadı');
    const { suspendedAt, ...rest } = r;
    return { ...rest, isOpen: rest.isOpen && !suspendedAt };
  }

  async setOpen(auth: IntegrationAuth, isOpen: boolean): Promise<IntegrationRestaurant> {
    await this.restaurants.updateSettings(auth.restaurantId, { isOpen });
    return this.restaurant(auth);
  }

  async listOrders(
    auth: IntegrationAuth,
    q: { status?: string; from?: string; to?: string },
  ): Promise<IntegrationOrder[]> {
    let where: Prisma.OrderWhereInput = { restaurantId: auth.restaurantId, ...VISIBLE_ORDER };
    if (!q.status || q.status === 'active') {
      where = { ...where, status: { in: [...ACTIVE_ORDER_STATUSES] } };
    } else if (q.status === 'all') {
      const to = q.to ? new Date(q.to) : new Date();
      const from = q.from ? new Date(q.from) : new Date(to.getTime() - 86_400_000);
      if (Number.isNaN(to.getTime()) || Number.isNaN(from.getTime()))
        throw new BadRequestException('from/to ISO 8601 tarih olmalı');
      if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * 86_400_000 || from > to)
        throw new BadRequestException(`Tarih aralığı en fazla ${MAX_RANGE_DAYS} gün olabilir`);
      where = { ...where, createdAt: { gte: from, lt: to } };
    } else {
      throw new BadRequestException('status "active" ya da "all" olmalı');
    }
    const rows = await this.prisma.order.findMany({
      where,
      include: orderInclude,
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
    return rows.map((o) => this.toOrder(o, auth));
  }

  async getOrder(auth: IntegrationAuth, id: string): Promise<IntegrationOrder> {
    const o = await this.prisma.order.findFirst({
      where: { id, restaurantId: auth.restaurantId, ...VISIBLE_ORDER },
      include: orderInclude,
    });
    if (!o) throw new NotFoundException('Sipariş bulunamadı');
    return this.toOrder(o, auth);
  }

  /** Onay, yola çıktı, teslim, iptal, ret: paneldeki butonlarla aynı kurallar */
  async updateStatus(
    auth: IntegrationAuth,
    id: string,
    status: OrderStatus,
    courier: CourierDto | null,
  ): Promise<IntegrationOrder> {
    await this.orders.updateStatus(id, status, auth.restaurantId, courier);
    return this.getOrder(auth, id);
  }

  listEvents(auth: IntegrationAuth, after: number, limit: number) {
    return this.events.list(auth.restaurantId, auth.sharePhone, after, limit);
  }

  async earnings(
    auth: IntegrationAuth,
    period: IntegrationEarnings['period'],
    date: string = trDateKey(),
  ): Promise<IntegrationEarnings> {
    const range = periodRange(period, date);
    const restaurantId = auth.restaurantId;
    const inRange = { gte: range.start, lt: range.end };
    const [delivered, closed, refunds] = await Promise.all([
      this.prisma.order.findMany({
        where: { restaurantId, status: 'DELIVERED', deliveredAt: inRange },
        select: {
          total: true,
          subtotal: true,
          deliveryFee: true,
          campaignDiscount: true,
          pointsDiscount: true,
          paymentMethod: true,
          commissionBps: true,
        },
      }),
      this.prisma.order.groupBy({
        by: ['status'],
        where: {
          restaurantId,
          ...VISIBLE_ORDER,
          status: { in: ['CANCELLED', 'REJECTED'] },
          updatedAt: inRange,
        },
        _count: { _all: true },
      }),
      this.prisma.order.findMany({
        where: {
          restaurantId,
          paymentStatus: { in: ['REFUNDED', 'WALLET_REFUNDED'] },
          refundedAt: inRange,
        },
        select: { total: true, paymentStatus: true },
      }),
    ]);
    const count = (s: string) => closed.find((c) => c.status === s)?._count._all ?? 0;
    return buildIntegrationEarnings(
      period,
      range,
      addDays(range.endKey, -1),
      delivered,
      { cancelled: count('CANCELLED'), rejected: count('REJECTED') },
      refunds,
      commissionPercent(),
    );
  }

  private toOrder(o: Parameters<typeof toIntegrationOrder>[0], auth: IntegrationAuth) {
    return toIntegrationOrder(o, {
      sharePhone: auth.sharePhone,
      defaultCommissionPercent: commissionPercent(),
    });
  }

  // ─── Restoran paneli: anahtar yönetimi ───

  async listKeys(restaurantId: string): Promise<IntegrationKeyDto[]> {
    const keys = await this.prisma.integrationKey.findMany({
      where: { restaurantId, revokedAt: null },
      select: keySelect,
      orderBy: { createdAt: 'asc' },
    });
    return keys.map(keyToDto);
  }

  /**
   * Yeni anahtar. Anahtar kazanç verisine de eriştiği için panelde Kazançlar
   * şifresi açılmış olmalı. Anahtar ve webhook sırrı yalnızca bir kez gösterilir.
   */
  async createKey(auth: RestaurantAuth, input: IntegrationKeyInput): Promise<CreatedIntegrationKey> {
    if (!earningsUnlocked(auth)) throw new ForbiddenException(EARNINGS_LOCKED_MESSAGE);
    const active = await this.prisma.integrationKey.count({
      where: { restaurantId: auth.restaurantId, revokedAt: null },
    });
    if (active >= MAX_INTEGRATION_KEYS)
      throw new BadRequestException(
        `En fazla ${MAX_INTEGRATION_KEYS} entegrasyon eklenebilir; kullanmadığınızı silin`,
      );
    const apiKey = generateApiKey();
    const webhookSecret = generateWebhookSecret();
    const row = await this.prisma.integrationKey.create({
      data: {
        restaurantId: auth.restaurantId,
        name: input.name.trim(),
        keyPreview: previewApiKey(apiKey),
        keyHash: hashApiKey(apiKey),
        webhookUrl: checkWebhook(input.webhookUrl),
        webhookSecret,
        sharePhone: input.sharePhone ?? false,
      },
      select: keySelect,
    });
    return { ...keyToDto(row), apiKey, webhookSecret };
  }

  async updateKey(
    restaurantId: string,
    id: string,
    input: Partial<IntegrationKeyInput>,
  ): Promise<IntegrationKeyDto> {
    await this.ownKey(restaurantId, id);
    const row = await this.prisma.integrationKey.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.webhookUrl !== undefined ? { webhookUrl: checkWebhook(input.webhookUrl) } : {}),
        ...(input.sharePhone !== undefined ? { sharePhone: input.sharePhone } : {}),
      },
      select: keySelect,
    });
    return keyToDto(row);
  }

  async revokeKey(restaurantId: string, id: string): Promise<{ ok: true }> {
    await this.ownKey(restaurantId, id);
    await this.prisma.integrationKey.update({
      where: { id },
      data: { revokedAt: new Date(), webhookUrl: null },
    });
    return { ok: true };
  }

  async testWebhook(restaurantId: string, id: string): Promise<WebhookResult> {
    const key = await this.ownKey(restaurantId, id);
    if (!key.webhookUrl) throw new BadRequestException('Önce webhook adresi girin');
    return this.events.sendTest({ ...key, webhookUrl: key.webhookUrl });
  }

  private async ownKey(restaurantId: string, id: string) {
    const key = await this.prisma.integrationKey.findFirst({
      where: { id, restaurantId, revokedAt: null },
      select: { id: true, webhookUrl: true, webhookSecret: true, sharePhone: true },
    });
    if (!key) throw new NotFoundException('Entegrasyon bulunamadı');
    return key;
  }
}
