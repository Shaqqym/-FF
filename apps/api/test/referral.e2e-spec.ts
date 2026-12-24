/**
 * Arkadaşını davet et: referans kodu, kayıtta kod, ilk 500 TL+ teslim
 * edilmiş siparişte davet edene bir kez ödül.
 * Gerçek veritabanı ister (bkz. orders.e2e-spec.ts); yoksa atlanır.
 */
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import {
  REFERRAL_MIN_ORDER_KURUS,
  REFERRAL_REWARD_POINTS,
  type AdminCustomerDetail,
  type AdminReferralList,
  type CustomerAuthResponse,
  type OrderDto,
  type ReferralSummaryDto,
  type RestaurantDetail,
  type RestaurantSummary,
  type PointsDto,
} from '@uff/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

let dbReady = false;
try {
  const probe = new PrismaService();
  dbReady = (await probe.restaurant.count()) > 0;
  await probe.$disconnect();
} catch {
  dbReady = false;
}

const ADMIN_PASSWORD = 'referans-test-admin';

describe.skipIf(!dbReady)('Arkadaşını davet et (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let restaurant: RestaurantDetail;
  let panel: ReturnType<typeof request.agent>;
  const stamp = Date.now().toString().slice(-5);
  const userIds: string[] = [];
  const prevAdmin = process.env.ADMIN_PASSWORD;

  async function signup(phoneTail: string, referralCode?: string, expect = 201) {
    const res = await request(baseUrl)
      .post('/api/auth/customer/signup')
      .send({
        name: `Davet Test ${phoneTail}`,
        phone: `0557${stamp}${phoneTail}`,
        password: 'davet-12345',
        ...(referralCode !== undefined ? { referralCode } : {}),
      })
      .expect(expect);
    if (expect !== 201) return { res };
    const body = res.body as CustomerAuthResponse;
    userIds.push(body.customer.id);
    return {
      res,
      phone: body.customer.phone,
      id: body.customer.id,
      agent: request.agent(baseUrl).set('Authorization', `Bearer ${body.token}`),
    };
  }

  async function deliveredOrder(agent: ReturnType<typeof request.agent>, minSubtotal: number, customerPhone: string) {
    const item = restaurant.categories.flatMap((c) => c.items).find((i) => i.available)!;
    const qty = Math.max(
      Math.ceil(restaurant.minOrderAmount / item.price),
      Math.ceil(minSubtotal / item.price),
      1,
    );
    const order = (
      await agent
        .post('/api/orders')
        .send({
          restaurantId: restaurant.id,
          paymentMethod: 'CASH_ON_DELIVERY',
          customerName: 'Davet Test',
          customerPhone,
          deliveryAddress: 'Test Mh. Deneme Sk. No:9, Merkez / Isparta',
          items: [{ menuItemId: item.id, quantity: qty }],
        })
        .expect((r) => {
          if (r.status !== 201) throw new Error(`Sipariş: ${r.status} ${JSON.stringify(r.body)}`);
        })
    ).body as OrderDto;
    for (const status of ['PREPARING', 'ON_THE_WAY', 'DELIVERED'])
      await panel.patch(`/api/orders/${order.id}/status`).send({ status }).expect(200);
    return order;
  }

  beforeAll(async () => {
    process.env.ADMIN_PASSWORD = ADMIN_PASSWORD;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    await app.listen(0);
    baseUrl = await app.getUrl();
    prisma = app.get(PrismaService);
    const list = (await request(baseUrl).get('/api/restaurants').expect(200))
      .body as RestaurantSummary[];
    const open = list.find((r) => r.isOpen)!;
    const login = await request(baseUrl)
      .post('/api/auth/restaurant/login')
      .send({ login: `${open.slug}@ornek.uff`, password: 'ornek1234' })
      .expect(200);
    panel = request.agent(baseUrl).set('Authorization', `Bearer ${login.body.token as string}`);
    restaurant = (await request(baseUrl).get(`/api/restaurants/${open.id}`).expect(200)).body;
  });

  afterAll(async () => {
    if (prisma && userIds.length) {
      await prisma.order.deleteMany({ where: { customerId: { in: userIds } } });
      await prisma.user.updateMany({ where: { id: { in: userIds } }, data: { referredById: null } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    process.env.ADMIN_PASSWORD = prevAdmin;
    await app?.close();
  });

  it('kod üretir, davetliye ilk 500 TL+ teslimde bir kez ödül verir', async () => {
    const referrer = await signup('01');
    const summary = (await referrer.agent!.get('/api/me/referral').expect(200)).body as ReferralSummaryDto;
    expect(summary.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(summary.rewardPoints).toBe(REFERRAL_REWARD_POINTS);
    // Aynı kod tekrar istenince değişmez
    const again = (await referrer.agent!.get('/api/me/referral').expect(200)).body as ReferralSummaryDto;
    expect(again.code).toBe(summary.code);

    // Geçersiz kod: kayıt olmaz
    const bad = await signup('02', 'ZZZZZZ', 400);
    expect(bad.res.body.message).toMatch(/davet kodu/i);

    // Küçük harf / boşluklu yazılsa da tanınır
    const friend = await signup('03', ` ${summary.code.toLowerCase()} `);
    const friendRow = await prisma.user.findUnique({ where: { id: friend.id } });
    expect(friendRow?.referredById).toBe(referrer.id);

    // 500 TL altı sipariş ödül vermez
    const item = restaurant.categories.flatMap((c) => c.items).find((i) => i.available)!;
    if (Math.max(restaurant.minOrderAmount, item.price) < REFERRAL_MIN_ORDER_KURUS) {
      const small = await deliveredOrder(friend.agent!, 0, friend.phone!);
      expect(small.subtotal).toBeLessThan(REFERRAL_MIN_ORDER_KURUS);
      const w0 = (await referrer.agent!.get('/api/me/wallet').expect(200)).body as PointsDto;
      expect(w0.balance).toBe(0);
    }

    // 500 TL+ ilk teslim: ödül
    const big = await deliveredOrder(friend.agent!, REFERRAL_MIN_ORDER_KURUS, friend.phone!);
    const w1 = (await referrer.agent!.get('/api/me/wallet').expect(200)).body as PointsDto;
    expect(w1.balance).toBe(REFERRAL_REWARD_POINTS);
    expect(w1.entries[0]).toMatchObject({ reason: 'REFERRAL_REWARD', orderId: big.id });

    // İkinci büyük sipariş: tekrar ödül yok
    await deliveredOrder(friend.agent!, REFERRAL_MIN_ORDER_KURUS, friend.phone!);
    const w2 = (await referrer.agent!.get('/api/me/wallet').expect(200)).body as PointsDto;
    expect(w2.balance).toBe(REFERRAL_REWARD_POINTS);

    const after = (await referrer.agent!.get('/api/me/referral').expect(200)).body as ReferralSummaryDto;
    expect(after).toMatchObject({ invitedCount: 1, rewardedCount: 1, earnedPoints: REFERRAL_REWARD_POINTS });
    expect(after.invited[0]!.rewarded).toBe(true);

    // Admin: müşteri detayında ve davet listesinde görünür
    const adminLogin = await request(baseUrl)
      .post('/api/admin/login')
      .send({ password: ADMIN_PASSWORD })
      .expect(200);
    const admin = request.agent(baseUrl).set('Authorization', `Bearer ${adminLogin.body.token as string}`);
    const detail = (await admin.get(`/api/admin/customers/${referrer.id}`).expect(200)).body as AdminCustomerDetail;
    expect(detail.referral?.code).toBe(summary.code);
    expect(detail.referral?.invited).toHaveLength(1);
    const friendDetail = (await admin.get(`/api/admin/customers/${friend.id}`).expect(200))
      .body as AdminCustomerDetail;
    expect(friendDetail.referral?.referredBy?.id).toBe(referrer.id);
    expect(friendDetail.referral?.rewardOrderId).toBe(big.id);
    const all = (await admin.get('/api/admin/referrals').expect(200)).body as AdminReferralList;
    expect(all.rows.some((r) => r.invited.id === friend.id && r.rewardedAt)).toBe(true);
  });

  it('misafir olarak daha önce sipariş teslim almış numara kod kullanamaz', async () => {
    const referrer = await signup('11');
    const { code } = (await referrer.agent!.get('/api/me/referral').expect(200)).body as ReferralSummaryDto;
    const phone = `0557${stamp}12`;
    // Girişsiz (eski sürüm) sipariş: numarayla misafir kaydı açılır
    const guestOrder = await deliveredOrder(request.agent(baseUrl), 0, phone);
    const guest = await prisma.order.findUnique({ where: { id: guestOrder.id }, select: { customerId: true } });
    userIds.push(guest!.customerId);
    const res = await request(baseUrl)
      .post('/api/auth/customer/signup')
      .send({ name: 'Misafir', phone, password: 'davet-12345', referralCode: code })
      .expect(400);
    expect(res.body.message).toMatch(/daha önce sipariş/);
    // Kodsuz kayıt olur
    await request(baseUrl)
      .post('/api/auth/customer/signup')
      .send({ name: 'Misafir', phone, password: 'davet-12345' })
      .expect(201);
  });
});
