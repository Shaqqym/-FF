/**
 * Güncelleme listesi (2026-12-14): 3 dakika iptal kuralı, ücretsiz teslimat
 * kampanyası, kampanya seçimi, sürpriz paket boyu ve fiyat tavanı, bildirimler,
 * kayıtlı adresler, yardım merkezi, şifremi unuttum, rastgele oyunlar.
 * Gerçek veritabanı ister; yoksa atlanır.
 */
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import {
  GAME_WIN_POINTS,
  type AddressDto,
  type CustomerAuthResponse,
  type ForgotPasswordResponse,
  type GameStateDto,
  type OrderDto,
  type PlatformSettingsDto,
  type RestaurantDetail,
  type RestaurantSummary,
  type SupportTicketDto,
} from '@uff/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { PushService } from '../src/platform/push.service.js';
import { SettingsService } from '../src/platform/settings.service.js';
import { CustomerPlatformService } from '../src/platform/customer-platform.service.js';
import { gameType, type GameRow } from '../src/growth/games.js';

let dbReady = false;
try {
  const probe = new PrismaService();
  dbReady = (await probe.restaurant.count()) > 0;
  await probe.$disconnect();
} catch {
  dbReady = false;
}

describe.skipIf(!dbReady)('Platform güncellemeleri (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let push: PushService;
  let settings: SettingsService;
  let restaurant: RestaurantDetail;
  let panel: ReturnType<typeof request.agent>;
  let customer: ReturnType<typeof request.agent>;
  let customerId: string;
  let originalSettings: PlatformSettingsDto;
  const phone = `0557${Date.now().toString().slice(-7)}`;
  const packages: string[] = [];
  const campaigns: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    await app.listen(0);
    baseUrl = await app.getUrl();
    prisma = app.get(PrismaService);
    push = app.get(PushService);
    settings = app.get(SettingsService);
    originalSettings = await settings.get();
    const list = (await request(baseUrl).get('/api/restaurants').expect(200)).body as RestaurantSummary[];
    const open = list.find((r) => r.isOpen)!;
    const login = await request(baseUrl)
      .post('/api/auth/restaurant/login')
      .send({ login: `${open.slug}@ornek.uff`, password: 'ornek1234' })
      .expect(200);
    panel = request.agent(baseUrl).set('Authorization', `Bearer ${login.body.token as string}`);
    const signup = (
      await request(baseUrl)
        .post('/api/auth/customer/signup')
        .send({ name: 'Platform Test', phone, password: 'platform-123' })
        .expect(201)
    ).body as CustomerAuthResponse;
    customerId = signup.customer.id;
    customer = request.agent(baseUrl).set('Authorization', `Bearer ${signup.token}`);
    restaurant = (await request(baseUrl).get(`/api/restaurants/${open.id}`).expect(200)).body;
  });

  afterAll(async () => {
    if (prisma) {
      await settings.update(originalSettings);
      await prisma.order.deleteMany({ where: { customerId } });
      await prisma.user.deleteMany({ where: { id: customerId } });
      await prisma.surprisePackage.deleteMany({ where: { id: { in: packages } } });
      await prisma.campaign.deleteMany({ where: { id: { in: campaigns } } });
    }
    await app?.close();
  });

  const item = () => restaurant.categories.flatMap((c) => c.items).find((i) => i.available)!;
  const qty = () => Math.max(2, Math.ceil(restaurant.minOrderAmount / item().price));
  const orderBody = (extra: object = {}) => ({
    restaurantId: restaurant.id,
    items: [{ menuItemId: item().id, quantity: qty() }],
    paymentMethod: 'CASH_ON_DELIVERY',
    customerName: 'Platform Test',
    customerPhone: phone,
    deliveryAddress: 'Test Mh. Deneme Sk. No:3, Merkez / Isparta',
    deliveryArea: restaurant.deliveryAreas?.[0],
    ...extra,
  });
  const place = async (extra: object = {}) =>
    (await customer.post('/api/orders').send(orderBody(extra)).expect(201)).body as OrderDto;

  it('ücretsiz teslimat kampanyası: teslimat 0, normal ücret ayrıca görünür', async () => {
    await prisma.restaurant.update({ where: { id: restaurant.id }, data: { deliveryFee: 1500 } });
    await settings.update({ freeDelivery: true });
    const detail = (await request(baseUrl).get(`/api/restaurants/${restaurant.id}`).expect(200))
      .body as RestaurantDetail;
    expect(detail.deliveryFee).toBe(0);
    expect(detail.originalDeliveryFee).toBe(1500);
    const order = await place();
    expect(order.deliveryFee).toBe(0);
    expect(order.deliveryFeeWaived).toBe(1500);
    expect(order.total).toBe(order.subtotal - order.campaignDiscount);

    await settings.update({ freeDelivery: false });
    const paidDelivery = await place();
    expect(paidDelivery.deliveryFee).toBe(1500);
    await settings.update({ freeDelivery: true });
  });

  it('müşteri ilk 3 dakikada iptal edebilir (onaylansa bile), sonra edemez', async () => {
    const a = await place();
    await panel.patch(`/api/orders/${a.id}/status`).send({ status: 'PREPARING' }).expect(200);
    const cancelled = await customer.post(`/api/orders/${a.id}/cancel`).expect(200);
    expect(cancelled.body.status).toBe('CANCELLED');

    const b = await place();
    await prisma.order.update({
      where: { id: b.id },
      data: { createdAt: new Date(Date.now() - 3 * 60_000 - 1000) },
    });
    const late = await customer.post(`/api/orders/${b.id}/cancel`).expect(400);
    expect(late.body.message).toContain('3 dakika');
  });

  it('kampanya sepette seçilir; null ile kampanyasız, geçersiz kampanya reddedilir', async () => {
    const c = (
      await panel
        .post(`/api/restaurants/${restaurant.id}/campaigns`)
        .send({ title: 'Test %10', type: 'PERCENT', value: 10 })
        .expect(201)
    ).body as { id: string };
    campaigns.push(c.id);
    const withCampaign = await place({ campaignId: c.id });
    expect(withCampaign.campaignTitle).toBe('Test %10');
    const without = await place({ campaignId: null });
    expect(without.campaignDiscount).toBe(0);
    await customer.post('/api/orders').send(orderBody({ campaignId: 'yok' })).expect(400);
    await panel.patch(`/api/campaigns/${c.id}`).send({ active: false }).expect(200);
  });

  it('sürpriz paket boyu ve fiyat tavanı; açılınca herkese bildirim', async () => {
    await customer
      .post('/api/me/push-token')
      .send({ token: 'ExponentPushToken[test-platform]', platform: 'android' })
      .expect(200);
    await settings.update({ packageMaxPrices: { SMALL: 10_000, MEDIUM: 20_000, LARGE: 40_000 } });
    const over = await panel
      .post(`/api/restaurants/${restaurant.id}/surprise-packages`)
      .send({ size: 'SMALL', title: 'Pahalı', originalPrice: 30_000, price: 12_000, quantity: 1, durationMinutes: 60 })
      .expect(400);
    expect(over.body.message).toContain('Küçük paket');
    await panel
      .post(`/api/restaurants/${restaurant.id}/surprise-packages`)
      .send({ title: 'Boysuz', originalPrice: 30_000, price: 9_000, quantity: 1, durationMinutes: 60 })
      .expect(400);

    push.sent.length = 0;
    const pkg = (
      await panel
        .post(`/api/restaurants/${restaurant.id}/surprise-packages`)
        .send({ size: 'LARGE', title: 'Aile paketi', originalPrice: 80_000, price: 35_000, quantity: 2, durationMinutes: 60 })
        .expect(201)
    ).body as { id: string; size: string };
    packages.push(pkg.id);
    expect(pkg.size).toBe('LARGE');
    await new Promise((r) => setTimeout(r, 100));
    const sent = push.sent.find((p) => p.data?.type === 'package');
    expect(sent?.to).toContain('ExponentPushToken[test-platform]');
    expect(sent?.title).toContain(restaurant.name);
    expect(sent?.body).toContain('Büyük paket');

    const pub = (await request(baseUrl).get('/api/settings').expect(200)).body as PlatformSettingsDto;
    expect(pub.packageMaxPrices.SMALL).toBe(10_000);
  });

  it('yola çıkınca ve teslim edilince müşteriye bildirim; oyun rastgele, kazanınca 10 ÜFFpara', async () => {
    push.sent.length = 0;
    const order = await place();
    await panel.patch(`/api/orders/${order.id}/status`).send({ status: 'PREPARING' }).expect(200);
    await panel.patch(`/api/orders/${order.id}/status`).send({ status: 'ON_THE_WAY' }).expect(200);
    await panel.patch(`/api/orders/${order.id}/status`).send({ status: 'DELIVERED' }).expect(200);
    await new Promise((r) => setTimeout(r, 100));
    const titles = push.sent.filter((p) => p.data?.type === 'order').map((p) => p.title);
    expect(titles).toEqual(['🛵 Siparişin yola çıktı', '✅ Siparişin teslim edildi']);

    const started = (
      await customer.post(`/api/me/orders/${order.id}/game/start`).send({ random: true }).expect(200)
    ).body as GameStateDto;
    expect(started.status).toBe('PLAYING');
    expect(started).not.toHaveProperty('answer');
    // Sunucudaki gizli duruma bakarak kazanan hamleyi yap
    const row = (await prisma.orderGame.findUnique({ where: { orderId: order.id } })) as GameRow;
    const data = row.data as Record<string, unknown>;
    let state: GameStateDto;
    const move = (body: object) =>
      customer.post(`/api/me/orders/${order.id}/game/move`).send(body).expect(200);
    switch (gameType(row)) {
      case 'WORD':
      case 'EMOJI':
        state = (await move({ guess: row.word })).body;
        break;
      case 'QUIZ':
      case 'MATH':
        state = (await move({ answers: (data.qs as { answer: number }[]).map((q) => q.answer) })).body;
        break;
      case 'NUMBER':
        state = (await move({ number: data.secret })).body;
        break;
      case 'MEMORY': {
        const deck = data.deck as string[];
        const done = new Set<number>();
        state = started;
        for (let i = 0; i < deck.length; i++) {
          if (done.has(i)) continue;
          const j = deck.findIndex((f, k) => k !== i && f === deck[i]);
          done.add(i).add(j);
          state = (await move({ flip: [i, j] })).body;
        }
        break;
      }
    }
    expect(state!.status).toBe('WON');
    expect(state!.pointsAwarded).toBe(GAME_WIN_POINTS);
    const wallet = (await customer.get('/api/me/wallet').expect(200)).body;
    expect(wallet.balance).toBe(GAME_WIN_POINTS);
    // İkinci oyun yok
    const again = (await customer.post(`/api/me/orders/${order.id}/game/start`).send({ random: true }).expect(200))
      .body as GameStateDto;
    expect(again.status).toBe('WON');
  });

  it('kayıtlı adresler: ekle, aynı adres tekrar eklenmez, düzenle, sil', async () => {
    const area = 'Fatih Mah.';
    const a = (
      await customer.post('/api/me/addresses').send({ label: 'Ev', area, address: 'Gül Sk. No:5 Daire 3' }).expect(201)
    ).body as AddressDto;
    await customer.post('/api/me/addresses').send({ label: 'Ev 2', area, address: 'Gül Sk. No:5 Daire 3' }).expect(201);
    await customer.post('/api/me/addresses').send({ label: 'İş', area, address: 'Çarşı Cd. No:12 Kat 2' }).expect(201);
    let list = (await customer.get('/api/me/addresses').expect(200)).body as AddressDto[];
    expect(list).toHaveLength(2);
    await customer
      .patch(`/api/me/addresses/${a.id}`)
      .send({ label: 'Evim', area, address: 'Gül Sk. No:5 Daire 4' })
      .expect(200);
    await customer.post('/api/me/addresses').send({ label: 'X', area: 'Olmayan', address: 'Bir yer 1234567' }).expect(400);
    await customer.delete(`/api/me/addresses/${a.id}`).expect(200);
    list = (await customer.get('/api/me/addresses').expect(200)).body;
    expect(list.map((x) => x.label)).toEqual(['İş']);
  });

  it('yardım merkezi: talep açılır, ÜFF yanıtlar, müşteri görür ve bildirim alır', async () => {
    const order = (await prisma.order.findFirst({ where: { customerId } }))!;
    const t = (
      await customer
        .post('/api/me/support')
        .send({ category: 'LATE', message: 'Siparişim çok gecikti, yardımcı olur musunuz?', orderId: order.id })
        .expect(201)
    ).body as SupportTicketDto;
    expect(t.status).toBe('OPEN');
    expect(t.order?.code).toBe(order.code);
    push.sent.length = 0;
    await app.get(CustomerPlatformService).reply(t.id, 'Restoranla görüştük, özür dileriz.');
    await new Promise((r) => setTimeout(r, 100));
    const mine = (await customer.get('/api/me/support').expect(200)).body as SupportTicketDto[];
    expect(mine[0]).toMatchObject({ status: 'ANSWERED', reply: 'Restoranla görüştük, özür dileriz.' });
    expect(push.sent.some((p) => p.data?.type === 'support')).toBe(true);
  });

  it('şifremi unuttum: SMS yokken kod yönetim panelinde, kodla yeni şifre', async () => {
    const res = (
      await request(baseUrl).post('/api/auth/password/forgot').send({ login: phone, account: 'customer' }).expect(200)
    ).body as ForgotPasswordResponse;
    expect(res.channel).toBe('SUPPORT');
    // Olmayan numara da aynı yanıtı alır (hesap var mı belli olmaz)
    await request(baseUrl)
      .post('/api/auth/password/forgot')
      .send({ login: '05999999999', account: 'customer' })
      .expect(200);
    const reset = (await prisma.passwordReset.findFirst({
      where: { userId: customerId, usedAt: null },
      orderBy: { createdAt: 'desc' },
    }))!;
    expect(reset.supportCode).toMatch(/^\d{6}$/);
    await request(baseUrl)
      .post('/api/auth/password/reset')
      .send({ login: phone, account: 'customer', code: '000000' === reset.supportCode ? '111111' : '000000', newPassword: 'yeni-sifre-1' })
      .expect(400);
    await request(baseUrl)
      .post('/api/auth/password/reset')
      .send({ login: phone, account: 'customer', code: reset.supportCode, newPassword: 'yeni-sifre-1' })
      .expect(200);
    // Eski oturum kapandı, yeni şifreyle girilir
    await customer.get('/api/auth/customer/me').expect(401);
    const login = await request(baseUrl)
      .post('/api/auth/customer/login')
      .send({ phone, password: 'yeni-sifre-1' })
      .expect(200);
    customer = request.agent(baseUrl).set('Authorization', `Bearer ${login.body.token as string}`);
    // Kod ikinci kez kullanılamaz
    await request(baseUrl)
      .post('/api/auth/password/reset')
      .send({ login: phone, account: 'customer', code: reset.supportCode, newPassword: 'baska-sifre-2' })
      .expect(400);
  });
});
