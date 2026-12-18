import { createHmac } from 'node:crypto';
import type { OrderRow } from '../orders/order-dto.js';
import {
  buildIntegrationEarnings,
  generateApiKey,
  hashApiKey,
  previewApiKey,
  signWebhook,
  toIntegrationOrder,
  webhookUrlProblem,
} from './integration-order.js';

function row(over: Partial<OrderRow> = {}): OrderRow {
  const now = new Date('2026-12-18T10:00:00Z');
  return {
    id: 'o1',
    code: 'ABC123',
    customerId: 'c1',
    restaurantId: 'r1',
    status: 'PENDING',
    commissionBps: 1000,
    paymentMethod: 'CASH_ON_DELIVERY',
    paymentStatus: 'NONE',
    paymentProvider: null,
    paymentToken: null,
    paymentId: null,
    paidAt: null,
    refundedAt: null,
    refundChoiceUntil: null,
    paymentError: null,
    subtotal: 20000,
    deliveryFee: 1500,
    deliveryFeeWaived: 0,
    campaignDiscount: 2000,
    campaignId: null,
    campaignTitle: 'İndirim',
    pointsUsed: 10,
    pointsDiscount: 500,
    total: 19000,
    prepMinutes: 15,
    etaMinutes: 35,
    preparingAt: null,
    onTheWayAt: null,
    customerName: 'Ali',
    customerPhone: '05551112233',
    deliveryAddress: 'Fatih Mah. 1',
    deliveryArea: 'Fatih Mah.',
    courierName: null,
    courierPhone: null,
    note: null,
    createdAt: now,
    updatedAt: now,
    deliveredAt: null,
    restaurant: { id: 'r1', name: 'R', address: 'A', phone: null, owner: null, staff: [] },
    items: [
      { id: 'i1', menuItemId: 'm1', surprisePackageId: null, name: 'Kebap', quantity: 2, unitPrice: 10000 },
    ],
    review: null,
    ...over,
  } as OrderRow;
}

describe('toIntegrationOrder', () => {
  it('tutarları ve komisyonu hesaplar, telefonu izne göre verir', () => {
    const o = toIntegrationOrder(row(), { sharePhone: false, defaultCommissionPercent: 10 });
    expect(o.customer.phone).toBeNull();
    expect(o.items[0]!.total).toBe(20000);
    expect(o.amounts.restaurantRevenue).toBe(19500);
    expect(o.amounts.commission).toBe(2000);
    expect(o.amounts.restaurantNet).toBe(17500);
    expect(o.payment.collectOnDelivery).toBe(19000);
    const withPhone = toIntegrationOrder(row(), { sharePhone: true, defaultCommissionPercent: 10 });
    expect(withPhone.customer.phone).toBe('05551112233');
  });

  it('iptal edilen siparişte gelir ve komisyon sıfır, iptal anı dolu', () => {
    const o = toIntegrationOrder(row({ status: 'CANCELLED' }), {
      sharePhone: true,
      defaultCommissionPercent: 10,
    });
    expect(o.amounts.commission).toBe(0);
    expect(o.amounts.restaurantNet).toBe(0);
    expect(o.payment.collectOnDelivery).toBe(0);
    expect(o.cancelledAt).not.toBeNull();
  });

  it('online ödemede kapıda tahsilat yok; eski siparişte varsayılan oran', () => {
    const o = toIntegrationOrder(row({ paymentMethod: 'ONLINE_CARD', commissionBps: null }), {
      sharePhone: true,
      defaultCommissionPercent: 15,
    });
    expect(o.payment.paidOnline).toBe(true);
    expect(o.payment.collectOnDelivery).toBe(0);
    expect(o.amounts.commission).toBe(3000);
  });
});

describe('buildIntegrationEarnings', () => {
  it('teslim edilenleri toplar, ÜFF üzerinden ödeneni ayırır', () => {
    const r = buildIntegrationEarnings(
      'day',
      { startKey: '2026-12-18', endKey: '2026-12-19' },
      '2026-12-18',
      [
        { total: 10000, subtotal: 10000, deliveryFee: 0, campaignDiscount: 0, pointsDiscount: 0, paymentMethod: 'ONLINE_CARD', commissionBps: 1000 },
        { total: 4500, subtotal: 5000, deliveryFee: 0, campaignDiscount: 0, pointsDiscount: 500, paymentMethod: 'CASH_ON_DELIVERY', commissionBps: null },
      ],
      { cancelled: 1, rejected: 2 },
      [{ total: 3000, paymentStatus: 'REFUNDED' }],
      10,
    );
    expect(r.revenue).toBe(15000);
    expect(r.commission).toBe(1500);
    expect(r.net).toBe(13500);
    expect(r.paidViaUff).toBe(10500);
    expect(r.collectedOnDelivery).toBe(4500);
    expect(r.refundedTotal).toBe(3000);
    expect(r.rejectedCount).toBe(2);
  });
});

describe('anahtar ve imza', () => {
  it('anahtar önekli, özeti sabit, önizleme kısa', () => {
    const k = generateApiKey();
    expect(k.startsWith('uff_live_')).toBe(true);
    expect(hashApiKey(k)).toHaveLength(64);
    expect(previewApiKey(k)).toContain('…');
    expect(previewApiKey(k).length).toBeLessThan(25);
  });

  it('imza HMAC-SHA256(secret, ts.body)', () => {
    const sig = signWebhook('s', 100, '{"a":1}');
    const expected = createHmac('sha256', 's').update('100.{"a":1}').digest('hex');
    expect(sig).toBe(`t=100,v1=${expected}`);
  });

  it('canlıda yalnızca herkese açık https adresleri', () => {
    expect(webhookUrlProblem('https://api.ornek.com/uff', true)).toBeNull();
    expect(webhookUrlProblem('http://api.ornek.com/uff', true)).not.toBeNull();
    expect(webhookUrlProblem('https://localhost/x', true)).not.toBeNull();
    expect(webhookUrlProblem('https://10.0.0.5/x', true)).not.toBeNull();
    expect(webhookUrlProblem('https://192.168.1.2/x', true)).not.toBeNull();
    expect(webhookUrlProblem('https://[::1]/x', true)).not.toBeNull();
    expect(webhookUrlProblem('http://127.0.0.1:4000/x', false)).toBeNull();
    expect(webhookUrlProblem('ftp://x', false)).not.toBeNull();
  });
});
