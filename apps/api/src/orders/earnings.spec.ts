import { periodRange, trDateKey, type PaymentMethod } from '@uff/shared';
import type { DeliveredRow } from './earnings.js';
import { buildEarningsReport } from './earnings.js';

describe('Türkiye saati yardımcıları', () => {
  it('gece yarısından sonrası Türkiye saatine göre ertesi gün sayılır', () => {
    // 21:30 UTC = 00:30 Türkiye
    expect(trDateKey(new Date('2026-12-06T21:30:00Z'))).toBe('2026-12-07');
    expect(trDateKey(new Date('2026-12-06T20:59:00Z'))).toBe('2026-12-06');
  });

  it('hafta pazartesi başlar, ay ayın 1inde', () => {
    // 2026-12-09 bir çarşamba
    expect(periodRange('week', '2026-12-09')).toMatchObject({
      startKey: '2026-12-07',
      endKey: '2026-12-14',
    });
    expect(periodRange('week', '2026-12-13')).toMatchObject({
      startKey: '2026-12-07',
    });
    expect(periodRange('month', '2026-12-31')).toMatchObject({
      startKey: '2026-12-01',
      endKey: '2027-01-01',
    });
    expect(periodRange('day', '2026-12-07').start.toISOString()).toBe(
      '2026-12-06T21:00:00.000Z',
    );
  });
});

describe('buildEarningsReport', () => {
  const row = (
    iso: string,
    total: number,
    paymentMethod: PaymentMethod = 'CASH_ON_DELIVERY',
  ): DeliveredRow => ({
    total,
    subtotal: total - 1000,
    deliveryFee: 1000,
    paymentMethod,
    deliveredAt: new Date(iso),
  });

  it('haftalık raporu günlere böler ve toplar', () => {
    const r = buildEarningsReport(
      'week',
      periodRange('week', '2026-12-09'),
      [
        row('2026-12-07T09:00:00Z', 25000),
        row('2026-12-07T22:00:00Z', 15000, 'CARD_ON_DELIVERY'), // TR: 8 Aralık 01:00
      ],
      [{ status: 'CANCELLED', _count: { _all: 2 } }],
    );
    expect(r.orderCount).toBe(2);
    expect(r.total).toBe(40000);
    expect(r.deliveryFee).toBe(2000);
    expect(r.averageOrder).toBe(20000);
    expect(r.cancelledCount).toBe(2);
    expect(r.rejectedCount).toBe(0);
    expect(r.endDate).toBe('2026-12-13');
    expect(r.buckets).toHaveLength(7);
    expect(r.buckets[0]).toMatchObject({
      key: '2026-12-07',
      label: 'Pzt 7',
      total: 25000,
    });
    expect(r.buckets[1]).toMatchObject({ key: '2026-12-08', total: 15000 });
    expect(r.byPaymentMethod).toHaveLength(2);
  });

  it('günlük raporu saatlere böler', () => {
    const r = buildEarningsReport(
      'day',
      periodRange('day', '2026-12-07'),
      [row('2026-12-07T09:15:00Z', 30000)], // TR 12:15
      [],
    );
    expect(r.buckets).toHaveLength(24);
    expect(r.buckets[12]).toMatchObject({
      label: '12:00',
      orderCount: 1,
      total: 30000,
    });
  });
});
