import {
  PaymentMethod,
  addDays,
  trDateKey,
  trHour,
  type EarningsBucket,
  type EarningsReport,
  type PeriodRange,
  type ReportPeriod,
} from '@uff/shared';

export interface DeliveredRow {
  total: number;
  subtotal: number;
  deliveryFee: number;
  paymentMethod: PaymentMethod;
  deliveredAt: Date | null;
}

export interface ClosedCount {
  status: string;
  _count: { _all: number };
}

const DAY_NAMES_TR = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

function dayLabel(key: string, period: ReportPeriod): string {
  const d = new Date(`${key}T00:00:00Z`);
  return period === 'week'
    ? `${DAY_NAMES_TR[d.getUTCDay()]} ${d.getUTCDate()}`
    : String(d.getUTCDate());
}

/** Teslim edilen siparişlerden gün/hafta/ay raporu çıkarır (saf fonksiyon). */
export function buildEarningsReport(
  period: ReportPeriod,
  range: PeriodRange,
  delivered: DeliveredRow[],
  closed: ClosedCount[],
): EarningsReport {
  const buckets: EarningsBucket[] = [];
  if (period === 'day') {
    for (let h = 0; h < 24; h++) {
      buckets.push({
        key: String(h).padStart(2, '0'),
        label: `${String(h).padStart(2, '0')}:00`,
        orderCount: 0,
        total: 0,
      });
    }
  } else {
    for (let k = range.startKey; k < range.endKey; k = addDays(k, 1)) {
      buckets.push({
        key: k,
        label: dayLabel(k, period),
        orderCount: 0,
        total: 0,
      });
    }
  }
  const bucketIndex = new Map(buckets.map((b, i) => [b.key, i]));

  const byMethod = new Map<
    PaymentMethod,
    { orderCount: number; total: number }
  >();
  let total = 0;
  let subtotal = 0;
  let deliveryFee = 0;
  for (const o of delivered) {
    total += o.total;
    subtotal += o.subtotal;
    deliveryFee += o.deliveryFee;
    const m = byMethod.get(o.paymentMethod) ?? { orderCount: 0, total: 0 };
    m.orderCount++;
    m.total += o.total;
    byMethod.set(o.paymentMethod, m);
    if (o.deliveredAt) {
      const key =
        period === 'day'
          ? String(trHour(o.deliveredAt)).padStart(2, '0')
          : trDateKey(o.deliveredAt);
      const i = bucketIndex.get(key);
      if (i !== undefined) {
        buckets[i]!.orderCount++;
        buckets[i]!.total += o.total;
      }
    }
  }

  const count = (status: string) =>
    closed.find((c) => c.status === status)?._count._all ?? 0;

  return {
    period,
    startDate: range.startKey,
    endDate: addDays(range.endKey, -1),
    orderCount: delivered.length,
    total,
    subtotal,
    deliveryFee,
    averageOrder: delivered.length ? Math.round(total / delivered.length) : 0,
    byPaymentMethod: [...byMethod.entries()].map(([method, v]) => ({
      method,
      ...v,
    })),
    cancelledCount: count('CANCELLED'),
    rejectedCount: count('REJECTED'),
    buckets,
  };
}
