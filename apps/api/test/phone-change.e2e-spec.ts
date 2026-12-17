/**
 * Müşteri telefon değişikliği: şifre şart, dolu numara reddedilir; SMS
 * kapalıyken şifre yeterli, açıkken yeni numaraya giden kodla onaylanır.
 * Gerçek veritabanı ister; yoksa atlanır.
 */
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type {
  CustomerAuthResponse,
  CustomerPhoneChangeResponse,
} from '@uff/shared';
import request from 'supertest';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { SmsService } from '../src/platform/sms.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

let dbReady = false;
try {
  const probe = new PrismaService();
  dbReady = (await probe.restaurant.count()) > 0;
  await probe.$disconnect();
} catch {
  dbReady = false;
}

describe.skipIf(!dbReady)('Müşteri telefon değişikliği (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let sms: SmsService;
  const stamp = Date.now().toString().slice(-7);
  const phoneA = `0551${stamp}`;
  const phoneB = `0552${stamp}`;
  const phoneA2 = `0553${stamp}`;
  const guestPhone = `0554${stamp}`;
  const phoneA3 = `0557${stamp}`;
  const all = [phoneA, phoneB, phoneA2, guestPhone, phoneA3];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    await app.listen(0);
    baseUrl = await app.getUrl();
    prisma = app.get(PrismaService);
    sms = app.get(SmsService);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    const users = await prisma?.user.findMany({
      where: { phone: { in: all } },
      select: { id: true },
    });
    const ids = users?.map((u) => u.id) ?? [];
    await prisma?.order.deleteMany({ where: { customerId: { in: ids } } });
    await prisma?.user.deleteMany({ where: { id: { in: ids } } });
    await app?.close();
  });

  const signup = async (p: string) =>
    (
      await request(baseUrl)
        .post('/api/auth/customer/signup')
        .send({ name: 'Telefon Deneme', phone: p, password: 'gizli1234' })
        .expect(201)
    ).body as CustomerAuthResponse;

  it('SMS kapalıyken: şifre şart, dolu numara reddedilir, sonra yeni numarayla giriş', async () => {
    vi.spyOn(sms, 'configured', 'get').mockReturnValue(false);
    const a = await signup(phoneA);
    await signup(phoneB);
    const auth = { Authorization: `Bearer ${a.token}` };
    const change = (body: object) =>
      request(baseUrl).post('/api/auth/customer/phone').set(auth).send(body);

    await change({ phone: phoneA2, password: 'yanlis' }).expect(400);
    await change({ phone: '12345', password: 'gizli1234' }).expect(400);
    await change({ phone: phoneA, password: 'gizli1234' }).expect(400);
    await change({ phone: phoneB, password: 'gizli1234' }).expect(409);

    const res = (await change({ phone: phoneA2, password: 'gizli1234' }).expect(200))
      .body as CustomerPhoneChangeResponse;
    expect(res.status).toBe('CHANGED');
    expect(res.customer?.phone).toBe(phoneA2);

    await request(baseUrl)
      .post('/api/auth/customer/login')
      .send({ phone: phoneA, password: 'gizli1234' })
      .expect(401);
    await request(baseUrl)
      .post('/api/auth/customer/login')
      .send({ phone: phoneA2, password: 'gizli1234' })
      .expect(200);
  });

  it('SMS açıkken: kod yeni numaraya gider; misafir siparişleri doğrulanınca hesaba geçer', async () => {
    vi.spyOn(sms, 'configured', 'get').mockReturnValue(true);
    let sentTo = '';
    let sentText = '';
    vi.spyOn(sms, 'sendOtp').mockImplementation(async (to, text) => {
      sentTo = to;
      sentText = text;
      return true;
    });

    // O numarayla şifresiz (misafir) verilmiş bir sipariş
    const restaurant = await prisma.restaurant.findFirstOrThrow({ select: { id: true } });
    const guest = await prisma.user.create({ data: { phone: guestPhone, name: 'Misafir' } });
    const order = await prisma.order.create({
      data: {
        code: `T${stamp}`,
        customerId: guest.id,
        restaurantId: restaurant.id,
        paymentMethod: 'CASH_ON_DELIVERY',
        subtotal: 100,
        deliveryFee: 0,
        total: 100,
        customerName: 'Misafir',
        customerPhone: guestPhone,
        deliveryAddress: 'Deneme',
        status: 'DELIVERED',
      },
    });

    const login = (
      await request(baseUrl)
        .post('/api/auth/customer/login')
        .send({ phone: phoneA2, password: 'gizli1234' })
        .expect(200)
    ).body as CustomerAuthResponse;
    const auth = { Authorization: `Bearer ${login.token}` };

    const res = (
      await request(baseUrl)
        .post('/api/auth/customer/phone')
        .set(auth)
        .send({ phone: guestPhone, password: 'gizli1234' })
        .expect(200)
    ).body as CustomerPhoneChangeResponse;
    expect(res.status).toBe('CODE_SENT');
    expect(sentTo).toBe(guestPhone);
    const code = /(\d{6})/.exec(sentText)![1]!;

    // Numara kod girilene kadar değişmez
    const me = await request(baseUrl).get('/api/auth/customer/me').set(auth).expect(200);
    expect(me.body.phone).toBe(phoneA2);

    const verify = (c: string, p = guestPhone) =>
      request(baseUrl).post('/api/auth/customer/phone/verify').set(auth).send({ phone: p, code: c });
    await verify(code === '000000' ? '111111' : '000000').expect(400);
    await verify(code, phoneA3).expect(400);
    const done = (await verify(code).expect(200)).body as CustomerPhoneChangeResponse;
    expect(done.status).toBe('CHANGED');
    expect(done.customer?.phone).toBe(guestPhone);
    // Kod bir kez kullanılır
    await verify(code).expect(400);

    const moved = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(moved.customerId).toBe(login.customer.id);
    expect(await prisma.user.findUnique({ where: { id: guest.id } })).toBeNull();
  });
});
