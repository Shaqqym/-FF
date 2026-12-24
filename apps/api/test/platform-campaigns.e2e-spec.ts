/**
 * ÜFF kampanyaları (yönetim panelinden): sepet indirimi, kupon kodu, ilk
 * sipariş, kişi başı sınır, ÜFFpara iadesi. İndirim restoran kazancına dahil.
 * Gerçek veritabanı ister (bkz. orders.e2e-spec.ts); yoksa atlanır.
 */
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import {
  trDateKey,
  type AdminPlatformCampaignDto,
  type CustomerAuthResponse,
  type OrderDto,
  type PlatformCampaignDto,
  type RestaurantDetail,
  type RestaurantSummary,
  type PointsDto,
} from '@uff/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { OrdersService } from '../src/orders/orders.service.js';

let dbReady = false;
try {
  const probe = new PrismaService();
  dbReady = (await probe.restaurant.count()) > 0;
  await probe.$disconnect();
} catch {
  dbReady = false;
}

const ADMIN_PASSWORD = 'kampanya-test-admin';

describe.skipIf(!dbReady)('ÜFF kampanyaları (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let restaurant: RestaurantDetail;
  let panel: ReturnType<typeof request.agent>;
  let admin: ReturnType<typeof request.agent>;
  const stamp = Date.now().toString().slice(-5);
  const userIds: string[] = [];
  const campaignIds: string[] = [];
  const prevAdmin = process.env.ADMIN_PASSWORD;

  async function signup(tail: string) {
    const res = await request(baseUrl)
      .post('/api/auth/customer/signup')
      .send({ name: `Kampanya ${tail}`, phone: `0556${stamp}${tail}`, password: 'kampanya-123' })
      .expect(201);
    const body = res.body as CustomerAuthResponse;
    userIds.push(body.customer.id);
    return {
      id: body.customer.id,
      phone: body.customer.phone,
      agent: request.agent(baseUrl).set('Authorization', `Bearer ${body.token}`),
    };
  }

  function orderBody(phone: string, extra: Record<string, unknown> = {}, qty?: number) {
    const item = restaurant.categories.flatMap((c) => c.items).find((i) => i.available)!;
    const quantity = qty ?? Math.max(Math.ceil(Math.max(restaurant.minOrderAmount, 30000) / item.price), 1);
    return {
      restaurantId: restaurant.id,
      paymentMethod: 'CASH_ON_DELIVERY',
      customerName: 'Kampanya Test',
      customerPhone: phone,
      deliveryAddress: 'Test Mh. Deneme Sk. No:9, Merkez / Isparta',
      campaignId: null,
      items: [{ menuItemId: item.id, quantity }],
      ...extra,
    };
  }

  async function createCampaign(body: Record<string, unknown>) {
    const list = (await admin.post('/api/admin/platform-campaigns').send(body).expect(201))
      .body as AdminPlatformCampaignDto[];
    const c = list.find((x) => x.title === body.title)!;
    campaignIds.push(c.id);
    return c;
  }

  beforeAll(async () => {
    process.env.ADMIN_PASSWORD = ADMIN_PASSWORD;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    await app.listen(0);
    baseUrl = await app.getUrl();
    prisma = app.get(PrismaService);
    const list = (await request(baseUrl).get('/api/restaurants').expect(200)).body as RestaurantSummary[];
    const open = list.find((r) => r.isOpen)!;
    const login = await request(baseUrl)
      .post('/api/auth/restaurant/login')
      .send({ login: `${open.slug}@ornek.uff`, password: 'ornek1234' })
      .expect(200);
    panel = request.agent(baseUrl).set('Authorization', `Bearer ${login.body.token as string}`);
    restaurant = (await request(baseUrl).get(`/api/restaurants/${open.id}`).expect(200)).body;
    const adminLogin = await request(baseUrl).post('/api/admin/login').send({ password: ADMIN_PASSWORD }).expect(200);
    admin = request.agent(baseUrl).set('Authorization', `Bearer ${adminLogin.body.token as string}`);
  });

  afterAll(async () => {
    if (prisma) {
      if (userIds.length) await prisma.order.deleteMany({ where: { customerId: { in: userIds } } });
      if (campaignIds.length) await prisma.platformCampaign.deleteMany({ where: { id: { in: campaignIds } } });
      if (userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    process.env.ADMIN_PASSWORD = prevAdmin;
    await app?.close();
  });

  it('yönetim paneli ister', async () => {
    await request(baseUrl).get('/api/admin/platform-campaigns').expect(401);
    await admin
      .post('/api/admin/platform-campaigns')
      .send({ title: 'Hatalı', kind: 'DISCOUNT', type: 'PERCENT', value: 150 })
      .expect(400);
  });

  it('ilk siparişe % indirim: bir kez, restoran kazancı değişmez', async () => {
    const c = await createCampaign({
      title: `İlk sipariş ${stamp}`,
      kind: 'DISCOUNT',
      type: 'PERCENT',
      value: 20,
      maxAmount: 5000,
      firstOrderOnly: true,
      restaurantIds: [restaurant.id],
    });
    const u = await signup('01');
    const visible = (await u.agent.get(`/api/platform-campaigns?restaurantId=${restaurant.id}`).expect(200))
      .body as PlatformCampaignDto[];
    expect(visible.some((x) => x.id === c.id)).toBe(true);

    const before = await app.get(OrdersService).earnings(restaurant.id, 'day', trDateKey());
    // Seçmeden: en faydalı kampanya kendiliğinden uygulanır
    const order = (await u.agent.post('/api/orders').send(orderBody(u.phone)).expect(201)).body as OrderDto;
    const expected = Math.min(Math.round((order.subtotal * 20) / 100), 5000);
    expect(order.platformDiscount).toBe(expected);
    expect(order.platformCampaignTitle).toBe(c.title);
    expect(order.total).toBe(order.subtotal + order.deliveryFee - expected);
    for (const status of ['PREPARING', 'ON_THE_WAY', 'DELIVERED'])
      await panel.patch(`/api/orders/${order.id}/status`).send({ status }).expect(200);
    const after = await app.get(OrdersService).earnings(restaurant.id, 'day', trDateKey());
    // Restoran indirimsiz tutarı kazanır (indirimi ÜFF karşılar)
    expect(after.total - before.total).toBe(order.subtotal + order.deliveryFee);

    // İkinci sipariş: artık görünmez, seçilirse reddedilir
    const again = (await u.agent.get(`/api/platform-campaigns?restaurantId=${restaurant.id}`).expect(200))
      .body as PlatformCampaignDto[];
    expect(again.some((x) => x.id === c.id)).toBe(false);
    const res = await u.agent.post('/api/orders').send(orderBody(u.phone, { platformCampaignId: c.id })).expect(400);
    expect(res.body.message).toMatch(/ilk siparişte/);

    const list = (await admin.get('/api/admin/platform-campaigns').expect(200)).body as AdminPlatformCampaignDto[];
    expect(list.find((x) => x.id === c.id)).toMatchObject({ usedCount: 1, totalDiscount: expected });
    await admin.patch(`/api/admin/platform-campaigns/${c.id}/active`).send({ active: false }).expect(200);
  });

  it('kupon kodu: açık kupon kodu ile görünür, gizli kupon görünmez, yazılınca uygulanır', async () => {
    const c = await createCampaign({
      title: `Kupon ${stamp}`,
      kind: 'DISCOUNT',
      type: 'AMOUNT',
      value: 4000,
      minOrderAmount: 10000,
      code: `yaz${stamp}`,
      perCustomerLimit: 2,
    });
    expect(c.code).toBe(`YAZ${stamp}`);
    // Aynı kod ikinci kampanyada kullanılamaz
    await admin
      .post('/api/admin/platform-campaigns')
      .send({ title: 'Kopya', kind: 'DISCOUNT', type: 'AMOUNT', value: 100, code: `YAZ${stamp}` })
      .expect(409);
    const u = await signup('02');
    // Açık kupon kodu ile listelenir (restoran kapaklarında gösterilir)
    const visible = (await u.agent.get('/api/platform-campaigns').expect(200)).body as PlatformCampaignDto[];
    expect(visible.find((x) => x.id === c.id)?.code).toBe(`YAZ${stamp}`);
    // Gizli kupon listede yok, kodu yazan yine kullanır
    const secret = await createCampaign({
      title: `Gizli ${stamp}`,
      kind: 'DISCOUNT',
      type: 'AMOUNT',
      value: 1000,
      code: `GIZ${stamp}`,
      hidden: true,
    });
    const again = (await u.agent.get('/api/platform-campaigns').expect(200)).body as PlatformCampaignDto[];
    expect(again.some((x) => x.id === secret.id)).toBe(false);
    await u.agent.post('/api/platform-campaigns/coupon').send({ code: `giz${stamp}`, restaurantId: restaurant.id }).expect(200);
    await admin.delete(`/api/admin/platform-campaigns/${secret.id}`).expect(200);
    await u.agent.post('/api/platform-campaigns/coupon').send({ code: 'YANLIS', restaurantId: restaurant.id }).expect(400);
    const ok = (
      await u.agent.post('/api/platform-campaigns/coupon').send({ code: ` yaz${stamp} `, restaurantId: restaurant.id }).expect(200)
    ).body as PlatformCampaignDto;
    expect(ok).toMatchObject({ id: c.id, viaCode: true });

    for (let i = 0; i < 2; i++) {
      const o = (await u.agent.post('/api/orders').send(orderBody(u.phone, { couponCode: `YAZ${stamp}` })).expect(201))
        .body as OrderDto;
      expect(o.platformDiscount).toBe(4000);
    }
    const res = await u.agent.post('/api/orders').send(orderBody(u.phone, { couponCode: `YAZ${stamp}` })).expect(400);
    expect(res.body.message).toMatch(/en fazla 2 kez/);
    // İptal edilen sipariş kullanım sayılmaz: hakkı geri gelir
    const mine = await prisma.order.findFirstOrThrow({ where: { customerId: u.id }, orderBy: { createdAt: 'desc' } });
    await panel.patch(`/api/orders/${mine.id}/status`).send({ status: 'REJECTED' }).expect(200);
    await u.agent.post('/api/orders').send(orderBody(u.phone, { couponCode: `YAZ${stamp}` })).expect(201);

    await admin.delete(`/api/admin/platform-campaigns/${c.id}`).expect(200);
    const row = await prisma.platformCampaign.findUnique({ where: { id: c.id } });
    // Kullanılmış kampanya silinmez, durdurulur
    expect(row?.active).toBe(false);
  });

  it('ÜFFpara iadesi: teslimde cüzdana bir kez eklenir', async () => {
    const c = await createCampaign({
      title: `İade ${stamp}`,
      kind: 'CASHBACK',
      type: 'PERCENT',
      value: 10,
      perCustomerLimit: null,
    });
    const u = await signup('03');
    const order = (await u.agent.post('/api/orders').send(orderBody(u.phone)).expect(201)).body as OrderDto;
    expect(order.platformDiscount).toBe(0);
    const points = Math.floor(Math.round((order.subtotal * 10) / 100) / 100);
    expect(order.platformCashback).toBe(points);
    const w0 = (await u.agent.get('/api/me/wallet').expect(200)).body as PointsDto;
    expect(w0.balance).toBe(0);
    for (const status of ['PREPARING', 'ON_THE_WAY', 'DELIVERED'])
      await panel.patch(`/api/orders/${order.id}/status`).send({ status }).expect(200);
    const w1 = (await u.agent.get('/api/me/wallet').expect(200)).body as PointsDto;
    expect(w1.balance).toBe(points);
    expect(w1.entries[0]).toMatchObject({ reason: 'CAMPAIGN_CASHBACK', orderId: order.id });

    // Kampanyayı kullanmak istemeyen
    const none = (await u.agent.post('/api/orders').send(orderBody(u.phone, { platformCampaignId: null })).expect(201))
      .body as OrderDto;
    expect(none.platformCashback).toBe(0);
    await admin.delete(`/api/admin/platform-campaigns/${c.id}`).expect(200);
  });
});
