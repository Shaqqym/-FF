import {
  adminPassword,
  LoginLimiter,
  passwordMatches,
  signAdminToken,
  verifyAdminToken,
} from './admin-token.js';
import { buildStats, commissionOf, type AdminDeliveredRow } from './stats.js';

const row = (p: Partial<AdminDeliveredRow>): AdminDeliveredRow => ({
  restaurantId: 'r1',
  total: 10000,
  pointsDiscount: 0,
  subtotal: 9000,
  deliveryFee: 1000,
  paymentMethod: 'CASH_ON_DELIVERY',
  createdAt: new Date('2026-12-10T10:00:00Z'),
  deliveredAt: new Date('2026-12-10T10:40:00Z'),
  preparingAt: new Date('2026-12-10T10:02:00Z'),
  onTheWayAt: new Date('2026-12-10T10:22:00Z'),
  ...p,
});

describe('admin istatistikleri', () => {
  it('siparişte saklanan komisyon oranı restoranın bugünkü oranından önce gelir', () => {
    const s = buildStats(
      [row({ commissionBps: 1500 }), row({ commissionBps: null })],
      { orderCount: 2, cancelledCount: 0, rejectedCount: 0 },
      () => 8,
      8,
    );
    // %15 x 9000 (sipariş anındaki oran) + %8 x 9000 (eski sipariş: restoranın oranı)
    expect(s.commission).toBe(1350 + 720);
  });

  it('online / kapıda ayrımı, komisyon ve süreler', () => {
    const s = buildStats(
      [
        row({}),
        row({
          paymentMethod: 'ONLINE_CARD',
          total: 5000,
          pointsDiscount: 500,
          subtotal: 5500,
          deliveryFee: 0,
        }),
        row({
          restaurantId: 'r2',
          paymentMethod: 'CARD_ON_DELIVERY',
          onTheWayAt: null,
        }),
      ],
      { orderCount: 5, cancelledCount: 1, rejectedCount: 1 },
      (id) => (id === 'r2' ? 5 : 10),
      10,
    );
    expect(s.revenue).toBe(10000 + 5500 + 10000);
    expect(s.payments.online).toEqual({ orderCount: 1, total: 5500 });
    expect(s.payments.cash).toEqual({ orderCount: 1, total: 10000 });
    expect(s.payments.cardOnDelivery).toEqual({ orderCount: 1, total: 10000 });
    // %10 x 9000 + %10 x 5500 + %5 x 9000
    expect(s.commission).toBe(900 + 550 + 450);
    expect(s.cancelRate).toBeCloseTo(0.4);
    expect(s.avgPrepMinutes).toBe(20);
    expect(s.avgDeliveryMinutes).toBe(40);
  });

  it('sipariş yoksa oranlar boş', () => {
    const s = buildStats(
      [],
      { orderCount: 0, cancelledCount: 0, rejectedCount: 0 },
      () => 10,
      10,
    );
    expect(s.cancelRate).toBeNull();
    expect(s.avgPrepMinutes).toBeNull();
    expect(s.averageOrder).toBe(0);
  });

  it('komisyon kuruşa yuvarlanır', () => {
    expect(commissionOf(1234, 10)).toBe(123);
    expect(commissionOf(1235, 10)).toBe(124);
  });
});

describe('admin girişi', () => {
  const pw = 'cok-guclu-bir-sifre';

  it('kısa ya da boş şifreyle panel kapalı', () => {
    const old = process.env.ADMIN_PASSWORD;
    process.env.ADMIN_PASSWORD = 'kisa';
    expect(adminPassword()).toBeNull();
    process.env.ADMIN_PASSWORD = pw;
    expect(adminPassword()).toBe(pw);
    process.env.ADMIN_PASSWORD = old;
  });

  it('token doğrulanır, süresi dolunca ve şifre değişince geçersiz', () => {
    const now = Date.now();
    const { token } = signAdminToken(pw, now);
    expect(verifyAdminToken(token, pw, now)).toBe(true);
    expect(verifyAdminToken(token, 'baska-bir-sifre-123', now)).toBe(false);
    expect(verifyAdminToken(token, pw, now + 13 * 3600_000)).toBe(false);
    expect(verifyAdminToken(token + 'x', pw, now)).toBe(false);
    expect(verifyAdminToken('bozuk', pw, now)).toBe(false);
  });

  it('şifre karşılaştırma', () => {
    expect(passwordMatches(pw, pw)).toBe(true);
    expect(passwordMatches('yanlis', pw)).toBe(false);
  });

  it('5 hatalı denemeden sonra 15 dakika engeller', () => {
    const l = new LoginLimiter();
    const t = 1_000_000;
    for (let i = 0; i < 5; i++) l.fail('ip', t);
    expect(l.blockedMinutes('ip', t)).toBe(15);
    expect(l.blockedMinutes('ip', t + 15 * 60_000)).toBe(0);
  });
});
