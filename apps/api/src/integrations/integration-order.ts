import {
  INTEGRATION_KEY_PREFIX,
  type IntegrationEarnings,
  type IntegrationOrder,
  type PaymentMethod,
  type PaymentStatus,
  type PeriodRange,
} from '@uff/shared';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { commissionOf } from '../admin/stats.js';
import type { OrderRow } from '../orders/order-dto.js';

/** Yeni API anahtarı: uff_live_ + 32 rastgele bayt (base64url) */
export function generateApiKey(): string {
  return INTEGRATION_KEY_PREFIX + randomBytes(32).toString('base64url');
}

export function generateWebhookSecret(): string {
  return 'whsec_' + randomBytes(24).toString('base64url');
}

/** Veritabanında anahtarın kendisi değil özeti saklanır */
export function hashApiKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

/** Panelde gösterilen kısa hâli: uff_live_AbCd…wXyZ */
export function previewApiKey(key: string): string {
  return `${key.slice(0, INTEGRATION_KEY_PREFIX.length + 4)}…${key.slice(-4)}`;
}

/**
 * Webhook imzası: HMAC-SHA256(secret, `${timestamp}.${gövde}`), hex.
 * Başlık: X-UFF-Signature: t=<timestamp>,v1=<imza>
 */
export function signWebhook(secret: string, timestamp: number, body: string): string {
  const sig = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
  return `t=${timestamp},v1=${sig}`;
}

function privateIPv4(host: string): boolean {
  const p = host.split('.').map(Number);
  if (p.length !== 4) return false;
  const [a, b] = p as [number, number, number, number];
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/**
 * Webhook adresi kontrolü. Canlıda yalnızca https ve herkese açık adresler
 * (sunucunun iç ağına istek atılmasın). Geliştirmede http/localhost serbest.
 * Hata varsa Türkçe mesaj, yoksa null.
 */
export function webhookUrlProblem(
  raw: string,
  production = process.env.NODE_ENV === 'production',
): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return 'Webhook adresi geçerli bir URL olmalı';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    return 'Webhook adresi http(s) ile başlamalı';
  if (url.username || url.password)
    return 'Webhook adresinde kullanıcı adı/şifre olmamalı';
  if (!production) return null;
  if (url.protocol !== 'https:') return 'Webhook adresi https:// ile başlamalı';
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    (isIP(host) === 4 && privateIPv4(host)) ||
    (isIP(host) === 6 &&
      (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')))
  )
    return 'Webhook adresi internetten erişilebilir bir adres olmalı';
  return null;
}

const iso = (d: Date | null) => d?.toISOString() ?? null;

/** Sipariş kaydını programlara giden sabit biçime çevirir (saf fonksiyon). */
export function toIntegrationOrder(
  order: OrderRow,
  opts: { sharePhone: boolean; defaultCommissionPercent: number },
): IntegrationOrder {
  const closed = order.status === 'CANCELLED' || order.status === 'REJECTED';
  const online = order.paymentMethod === 'ONLINE_CARD';
  const percent =
    order.commissionBps != null ? order.commissionBps / 100 : opts.defaultCommissionPercent;
  // İptal/ret edilen siparişten gelir ve komisyon doğmaz
  const revenue = closed ? 0 : order.total + order.pointsDiscount;
  const commission = closed ? 0 : commissionOf(order.subtotal, percent);
  return {
    id: order.id,
    code: order.code,
    platform: 'UFF',
    status: order.status,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    acceptedAt: iso(order.preparingAt),
    onTheWayAt: iso(order.onTheWayAt),
    deliveredAt: iso(order.deliveredAt),
    cancelledAt: closed ? order.updatedAt.toISOString() : null,
    prepMinutes: order.prepMinutes,
    etaMinutes: order.etaMinutes,
    customer: {
      name: order.customerName,
      phone: opts.sharePhone ? order.customerPhone : null,
      address: order.deliveryAddress,
      area: order.deliveryArea,
    },
    note: order.note,
    courier: order.courierName
      ? { name: order.courierName, phone: order.courierPhone }
      : null,
    items: order.items.map((i) => ({
      id: i.id,
      menuItemId: i.menuItemId,
      name: i.name,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      total: i.unitPrice * i.quantity,
    })),
    payment: {
      method: order.paymentMethod,
      status: order.paymentStatus,
      paidOnline: online,
      collectOnDelivery: online || closed ? 0 : order.total,
      refundedAt: iso(order.refundedAt),
    },
    amounts: {
      subtotal: order.subtotal,
      deliveryFee: order.deliveryFee,
      campaignDiscount: order.campaignDiscount,
      campaignTitle: order.campaignTitle,
      platformDiscount: order.pointsDiscount,
      total: order.total,
      restaurantRevenue: revenue,
      commissionPercent: percent,
      commission,
      restaurantNet: revenue - commission,
    },
  };
}

export interface EarningsDeliveredRow {
  total: number;
  subtotal: number;
  deliveryFee: number;
  campaignDiscount: number;
  pointsDiscount: number;
  paymentMethod: PaymentMethod;
  commissionBps: number | null;
}

export interface EarningsRefundRow {
  total: number;
  paymentStatus: PaymentStatus;
}

/** Dönem kazancı (teslim edilenler), iptal/ret sayıları ve iadeler (saf fonksiyon). */
export function buildIntegrationEarnings(
  period: IntegrationEarnings['period'],
  range: Pick<PeriodRange, 'startKey' | 'endKey'>,
  endDate: string,
  delivered: EarningsDeliveredRow[],
  counts: { cancelled: number; rejected: number },
  refunds: EarningsRefundRow[],
  defaultCommissionPercent: number,
): IntegrationEarnings {
  const r: IntegrationEarnings = {
    period,
    startDate: range.startKey,
    endDate,
    deliveredCount: delivered.length,
    cancelledCount: counts.cancelled,
    rejectedCount: counts.rejected,
    revenue: 0,
    subtotal: 0,
    deliveryFee: 0,
    campaignDiscount: 0,
    platformDiscount: 0,
    commission: 0,
    net: 0,
    paidViaUff: 0,
    collectedOnDelivery: 0,
    refundedCount: refunds.length,
    refundedTotal: refunds.reduce((s, x) => s + x.total, 0),
  };
  for (const o of delivered) {
    const revenue = o.total + o.pointsDiscount;
    r.revenue += revenue;
    r.subtotal += o.subtotal;
    r.deliveryFee += o.deliveryFee;
    r.campaignDiscount += o.campaignDiscount;
    r.platformDiscount += o.pointsDiscount;
    r.commission += commissionOf(
      o.subtotal,
      o.commissionBps != null ? o.commissionBps / 100 : defaultCommissionPercent,
    );
    if (o.paymentMethod === 'ONLINE_CARD') r.paidViaUff += revenue;
    else {
      // Kapıda müşteriden alınan; ÜFFpara kısmı ÜFF'ten gelir
      r.collectedOnDelivery += o.total;
      r.paidViaUff += o.pointsDiscount;
    }
  }
  r.net = r.revenue - r.commission;
  return r;
}
