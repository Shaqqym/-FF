import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import {
  IntegrationEventType,
  type IntegrationEvent,
  type IntegrationEventsPage,
} from '@uff/shared';
import { commissionPercent } from '../auth/restaurant-terms.js';
import { orderInclude, type OrderRow } from '../orders/order-dto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { signWebhook, toIntegrationOrder } from './integration-order.js';

/** Webhook denemeleri arasındaki bekleme (ms): hemen, 10 sn, 1 dk, 5 dk */
const RETRY_DELAYS = [0, 10_000, 60_000, 300_000];
const WEBHOOK_TIMEOUT_MS = 8_000;
/** Olaylar bu kadar gün saklanır (kişisel veri tutmaz) */
const EVENT_RETENTION_DAYS = 30;

interface KeyTarget {
  id: string;
  webhookUrl: string;
  webhookSecret: string;
  sharePhone: boolean;
}

export interface WebhookResult {
  ok: boolean;
  status: number | null;
  error: string | null;
}

/**
 * Sipariş olaylarını kaydeder ve restoranın entegrasyon anahtarlarındaki
 * webhook adreslerine imzalı olarak gönderir. Ulaşamazsa birkaç kez tekrar
 * dener; program yine de GET /events ile kaçırdıklarını alabilir.
 */
@Injectable()
export class IntegrationEventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(IntegrationEventsService.name);
  private readonly timers = new Set<NodeJS.Timeout>();
  private cleanupTimer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    this.cleanupTimer = setInterval(() => void this.cleanup(), 6 * 60 * 60_000);
    this.cleanupTimer.unref();
  }

  onModuleDestroy() {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }

  /** Olayı kaydeder ve webhook'ları başlatır. Hata siparişi asla bozmaz. */
  record(type: IntegrationEventType, orderId: string): void {
    void this.recordAsync(type, orderId).catch((e: unknown) =>
      this.logger.warn(`Entegrasyon olayı kaydedilemedi (${orderId}): ${String(e)}`),
    );
  }

  /** Testler için: kaydı bekler */
  async recordAsync(type: IntegrationEventType, orderId: string): Promise<number | null> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { restaurantId: true, paymentStatus: true },
    });
    // Ödemesi beklenen ya da hiç ödenmemiş sipariş restorana hiç düşmemiştir
    if (!order || order.paymentStatus === 'AWAITING' || order.paymentStatus === 'UNPAID')
      return null;
    const keys = await this.prisma.integrationKey.findMany({
      where: { restaurantId: order.restaurantId, revokedAt: null },
      select: { id: true, webhookUrl: true, webhookSecret: true, sharePhone: true },
    });
    // Entegrasyonu olmayan restoran için olay tutulmaz
    if (keys.length === 0) return null;
    const event = await this.prisma.integrationEvent.create({
      data: { restaurantId: order.restaurantId, orderId, type },
    });
    for (const key of keys) {
      if (!key.webhookUrl) continue;
      this.schedule(event.id, { ...key, webhookUrl: key.webhookUrl }, 0);
    }
    return event.id;
  }

  /** Program kaldığı yerden okur: after'dan büyük olaylar, eskiden yeniye */
  async list(
    restaurantId: string,
    sharePhone: boolean,
    after: number,
    limit: number,
  ): Promise<IntegrationEventsPage> {
    const rows = await this.prisma.integrationEvent.findMany({
      where: { restaurantId, id: { gt: after } },
      orderBy: { id: 'asc' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const orders = await this.loadOrders(page.map((e) => e.orderId));
    const events: IntegrationEvent[] = [];
    for (const e of page) {
      const order = orders.get(e.orderId);
      if (!order) continue;
      events.push(this.toEvent(e, order, sharePhone));
    }
    return {
      events,
      nextAfter: page.length ? page[page.length - 1]!.id : after,
      hasMore: rows.length > limit,
    };
  }

  /** Panelden "Deneme gönder": sahte bir test olayı gönderir */
  async sendTest(key: KeyTarget): Promise<WebhookResult> {
    const body = JSON.stringify({
      id: 0,
      type: 'test',
      createdAt: new Date().toISOString(),
      message: 'ÜFF entegrasyon deneme bildirimi',
    });
    const result = await this.post(key, 'test', '0', body);
    await this.saveResult(key.id, result);
    return result;
  }

  private schedule(eventId: number, key: KeyTarget, attempt: number) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      void this.deliver(eventId, key, attempt);
    }, RETRY_DELAYS[attempt]);
    t.unref();
    this.timers.add(t);
  }

  private async deliver(eventId: number, key: KeyTarget, attempt: number) {
    try {
      // Anahtar bu arada silindiyse ya da adres değiştiyse güncel hâli kullanılır
      const current = await this.prisma.integrationKey.findUnique({
        where: { id: key.id },
        select: { webhookUrl: true, webhookSecret: true, sharePhone: true, revokedAt: true },
      });
      if (!current || current.revokedAt || !current.webhookUrl) return;
      const target = { ...key, ...current, webhookUrl: current.webhookUrl };
      const event = await this.prisma.integrationEvent.findUnique({ where: { id: eventId } });
      if (!event) return;
      const order = (await this.loadOrders([event.orderId])).get(event.orderId);
      if (!order) return;
      const body = JSON.stringify(this.toEvent(event, order, target.sharePhone));
      const result = await this.post(target, event.type, String(event.id), body);
      await this.saveResult(key.id, result);
      if (!result.ok && attempt + 1 < RETRY_DELAYS.length)
        this.schedule(eventId, target, attempt + 1);
    } catch (e) {
      this.logger.warn(`Webhook gönderilemedi (olay ${eventId}): ${String(e)}`);
    }
  }

  private async post(
    key: KeyTarget,
    type: string,
    deliveryId: string,
    body: string,
  ): Promise<WebhookResult> {
    const ts = Math.floor(Date.now() / 1000);
    try {
      const res = await fetch(key.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'UFF-Webhook/1',
          'X-UFF-Event': type,
          'X-UFF-Delivery': deliveryId,
          'X-UFF-Signature': signWebhook(key.webhookSecret, ts, body),
        },
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      });
      // Gövde okunmaz; bağlantı kapansın
      void res.body?.cancel();
      return res.ok
        ? { ok: true, status: res.status, error: null }
        : { ok: false, status: res.status, error: `HTTP ${res.status}` };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { ok: false, status: null, error: msg.slice(0, 200) };
    }
  }

  private async saveResult(keyId: string, r: WebhookResult) {
    await this.prisma.integrationKey.update({
      where: { id: keyId },
      data: { lastWebhookAt: new Date(), lastWebhookError: r.ok ? null : r.error },
    });
  }

  private async loadOrders(ids: string[]): Promise<Map<string, OrderRow>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.order.findMany({
      where: { id: { in: [...new Set(ids)] } },
      include: orderInclude,
    });
    return new Map(rows.map((o) => [o.id, o]));
  }

  private toEvent(
    e: { id: number; type: string; createdAt: Date; orderId: string },
    order: OrderRow,
    sharePhone: boolean,
  ): IntegrationEvent {
    return {
      id: e.id,
      type: e.type as IntegrationEventType,
      createdAt: e.createdAt.toISOString(),
      orderId: e.orderId,
      order: toIntegrationOrder(order, {
        sharePhone,
        defaultCommissionPercent: commissionPercent(),
      }),
    };
  }

  private async cleanup() {
    try {
      await this.prisma.integrationEvent.deleteMany({
        where: { createdAt: { lt: new Date(Date.now() - EVENT_RETENTION_DAYS * 86_400_000) } },
      });
    } catch (e) {
      this.logger.warn(`Eski entegrasyon olayları silinemedi: ${String(e)}`);
    }
  }
}

