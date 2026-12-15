import { Injectable, Logger } from '@nestjs/common';
import type { PushData } from '@uff/shared';
import { PrismaService } from '../prisma/prisma.service.js';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const CHUNK = 100;

export interface PushMessage {
  title: string;
  body: string;
  data?: PushData;
}

/** Gönderilen bildirimler (testler okur) */
export interface SentPush extends PushMessage {
  to: string[];
}

/**
 * Expo push bildirimleri. Uygulama açılışta Expo push token'ını kaydeder;
 * sunucu Expo'nun push servisine gönderir (Android'de FCM, iOS'ta APNs).
 * EXPO_ACCESS_TOKEN isteğe bağlı (Expo hesabında "push güvenliği" açıksa gerekir).
 * Testte ve PUSH_DISABLED=true iken gönderilmez, yalnızca sent'e yazılır.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  readonly sent: SentPush[] = [];
  private readonly disabled =
    process.env.PUSH_DISABLED === 'true' || process.env.NODE_ENV === 'test' || !!process.env.VITEST;

  constructor(private readonly prisma: PrismaService) {}

  async register(userId: string, token: string, platform: string | null) {
    await this.prisma.pushToken.upsert({
      where: { token },
      create: { token, userId, platform },
      update: { userId, platform },
    });
  }

  async unregister(token: string) {
    await this.prisma.pushToken.deleteMany({ where: { token } });
  }

  /** Belirli müşterilere (bütün cihazlarına) */
  async toUsers(userIds: string[], msg: PushMessage) {
    if (!userIds.length) return;
    const rows = await this.prisma.pushToken.findMany({
      where: { userId: { in: userIds } },
      select: { token: true },
    });
    await this.send(
      rows.map((r) => r.token),
      msg,
    );
  }

  /** Bildirim izni veren ve kampanya bildirimlerini açık tutan bütün müşterilere (restoran hesapları hariç) */
  async toAllCustomers(msg: PushMessage) {
    const rows = await this.prisma.pushToken.findMany({
      // Kampanya bildirimlerini kapatan müşteriler hariç
      where: { user: { restaurantId: null, notifyCampaignPush: true } },
      select: { token: true },
    });
    await this.send(
      rows.map((r) => r.token),
      msg,
    );
  }

  /** Arka planda gönderir; hata siparişi/işlemi etkilemez */
  fire(p: Promise<unknown>) {
    p.catch((e) => this.logger.warn(`Bildirim gönderilemedi: ${String(e)}`));
  }

  private async send(tokens: string[], msg: PushMessage) {
    const to = [...new Set(tokens)].filter((t) => /^Expo(nent)?PushToken\[.+\]$/.test(t));
    if (!to.length) return;
    if (this.disabled) {
      this.sent.push({ ...msg, to });
      return;
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    const access = process.env.EXPO_ACCESS_TOKEN?.trim();
    if (access) headers.Authorization = `Bearer ${access}`;
    for (let i = 0; i < to.length; i += CHUNK) {
      const batch = to.slice(i, i + CHUNK);
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify(
          batch.map((t) => ({
            to: t,
            title: msg.title,
            body: msg.body,
            data: msg.data ?? {},
            sound: 'default',
            channelId: 'default',
            priority: 'high',
          })),
        ),
      });
      const json = (await res.json().catch(() => null)) as {
        data?: { status: string; details?: { error?: string } }[];
      } | null;
      if (!res.ok) {
        this.logger.warn(`Expo push hatası: HTTP ${res.status}`);
        continue;
      }
      // Uygulamayı silen cihazların token'ları temizlenir
      const dead = (json?.data ?? [])
        .map((r, j) => (r.details?.error === 'DeviceNotRegistered' ? batch[j] : null))
        .filter((t): t is string => !!t);
      if (dead.length) await this.prisma.pushToken.deleteMany({ where: { token: { in: dead } } });
    }
  }
}
