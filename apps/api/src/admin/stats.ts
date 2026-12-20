import type { AdminRestaurantStats, PaymentMethod } from '@uff/shared';

export interface AdminDeliveredRow {
  restaurantId: string;
  /** Sipariş anındaki komisyon (baz puan); null: restoranın oranı */
  commissionBps?: number | null;
  total: number;
  pointsDiscount: number;
  /** ÜFF kampanyası indirimi (ÜFF karşılar) */
  platformDiscount?: number;
  subtotal: number;
  deliveryFee: number;
  paymentMethod: PaymentMethod;
  createdAt: Date;
  deliveredAt: Date | null;
  preparingAt: Date | null;
  onTheWayAt: Date | null;
}

export interface AdminCounts {
  /** Dönemde verilen sipariş (createdAt) */
  orderCount: number;
  cancelledCount: number;
  rejectedCount: number;
}

const minutesBetween = (a: Date, b: Date) =>
  (b.getTime() - a.getTime()) / 60000;

const avg = (xs: number[]) =>
  xs.length
    ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10
    : null;

/** Komisyon: ürün tutarı x oran (kuruşa yuvarlanır) */
export function commissionOf(subtotal: number, percent: number): number {
  return Math.round((subtotal * percent) / 100);
}

/**
 * Bir restoranın (ya da tüm platformun) dönem istatistiği. Saf fonksiyon.
 * percentOf: restoran id → komisyon yüzdesi (her siparişe kendi restoranının
 * oranı uygulanır, platform toplamı da böyle hesaplanır).
 */
export function buildStats(
  delivered: AdminDeliveredRow[],
  counts: AdminCounts,
  percentOf: (restaurantId: string) => number,
  displayPercent: number,
): AdminRestaurantStats {
  const payments = {
    online: { orderCount: 0, total: 0 },
    cash: { orderCount: 0, total: 0 },
    cardOnDelivery: { orderCount: 0, total: 0 },
  };
  let revenue = 0;
  let subtotal = 0;
  let deliveryFee = 0;
  let commission = 0;
  const prep: number[] = [];
  const delivery: number[] = [];
  for (const o of delivered) {
    // Puanla ödenen kısım ve ÜFF kampanyası indirimi restorana platformca
    // ödenir: kazanca dahil
    const total = o.total + o.pointsDiscount + (o.platformDiscount ?? 0);
    revenue += total;
    subtotal += o.subtotal;
    deliveryFee += o.deliveryFee;
    commission += commissionOf(
      o.subtotal,
      o.commissionBps != null
        ? o.commissionBps / 100
        : percentOf(o.restaurantId),
    );
    const bucket =
      o.paymentMethod === 'ONLINE_CARD'
        ? payments.online
        : o.paymentMethod === 'CASH_ON_DELIVERY'
          ? payments.cash
          : payments.cardOnDelivery;
    bucket.orderCount++;
    bucket.total += total;
    if (o.preparingAt && o.onTheWayAt) {
      const m = minutesBetween(o.preparingAt, o.onTheWayAt);
      if (m >= 0 && m < 24 * 60) prep.push(m);
    }
    if (o.deliveredAt) {
      const m = minutesBetween(o.createdAt, o.deliveredAt);
      if (m >= 0 && m < 24 * 60) delivery.push(m);
    }
  }
  const closed = counts.cancelledCount + counts.rejectedCount;
  return {
    orderCount: counts.orderCount,
    deliveredCount: delivered.length,
    cancelledCount: counts.cancelledCount,
    rejectedCount: counts.rejectedCount,
    cancelRate: counts.orderCount
      ? Math.min(1, closed / counts.orderCount)
      : null,
    revenue,
    subtotal,
    deliveryFee,
    averageOrder: delivered.length ? Math.round(revenue / delivered.length) : 0,
    payments,
    commissionPercent: displayPercent,
    commission,
    avgPrepMinutes: avg(prep),
    avgDeliveryMinutes: avg(delivery),
  };
}

/** Restoranın kayıtta kabul ettiği oran (baz puan) ya da varsayılan yüzde */
export function restaurantPercent(
  commissionBps: number | null,
  defaultPercent: number,
): number {
  return commissionBps == null ? defaultPercent : commissionBps / 100;
}
