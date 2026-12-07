/**
 * Müşteri hesabı: kayıt, giriş, sipariş geçmişi ve iptal. Gerçek veritabanı
 * ister (bkz. orders.e2e-spec.ts); yoksa atlanır.
 */
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type {
  CustomerAuthResponse,
  OrderDto,
  RestaurantDetail,
  RestaurantSummary,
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

describe.skipIf(!dbReady)('Müşteri hesabı (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  const stamp = Date.now().toString().slice(-7);
  const phone = `0558${stamp}`;
  const otherPhone = `0557${stamp}`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    await app.listen(0);
    baseUrl = await app.getUrl();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    const users = await prisma?.user.findMany({
      where: { phone: { in: [phone, otherPhone] } },
      select: { id: true },
    });
    for (const u of users ?? []) {
      await prisma.order.deleteMany({ where: { customerId: u.id } });
      await prisma.user.delete({ where: { id: u.id } });
    }
    await app?.close();
  });

  async function openRestaurantWithItem() {
    const list = (
      await request(baseUrl).get('/api/restaurants?city=isparta').expect(200)
    ).body as RestaurantSummary[];
    const open = list.find((r) => r.isOpen)!;
    const detail = (
      await request(baseUrl).get(`/api/restaurants/${open.id}`).expect(200)
    ).body as RestaurantDetail;
    const item = detail.categories
      .flatMap((c) => c.items)
      .find((i) => i.available)!;
    const qty = Math.max(1, Math.ceil(detail.minOrderAmount / item.price));
    return { restaurant: detail, item, qty };
  }

  it('misafir siparişi hesaba bağlanır, geçmişte görünür, yalnızca sahibi iptal edebilir', async () => {
    const { restaurant, item, qty } = await openRestaurantWithItem();
    const orderBody = {
      restaurantId: restaurant.id,
      items: [{ menuItemId: item.id, quantity: qty }],
      paymentMethod: 'CASH_ON_DELIVERY',
      customerName: 'Deneme Müşteri',
      customerPhone: phone,
      deliveryAddress: 'Test Mh. Deneme Sk. No:3 D:4, Merkez / Isparta',
    };

    // Önce misafir olarak sipariş
    const guest = (
      await request(baseUrl).post('/api/orders').send(orderBody).expect(201)
    ).body as OrderDto;

    // Aynı numarayla kayıt: eski misafir siparişi de hesapta görünür
    const signup = (
      await request(baseUrl)
        .post('/api/auth/customer/signup')
        .send({ name: 'Deneme Müşteri', phone, password: 'musteri-1234' })
        .expect(201)
    ).body as CustomerAuthResponse;
    expect(signup.customer.phone).toBe(phone);

    await request(baseUrl)
      .post('/api/auth/customer/signup')
      .send({ name: 'Başkası', phone, password: 'baska-12345' })
      .expect(409);
    await request(baseUrl)
      .post('/api/auth/customer/login')
      .send({ phone, password: 'yanlis-sifre' })
      .expect(401);
    const login = (
      await request(baseUrl)
        .post('/api/auth/customer/login')
        .send({ phone: '+90 ' + phone.slice(1), password: 'musteri-1234' })
        .expect(200)
    ).body as CustomerAuthResponse;
    const auth = { Authorization: `Bearer ${login.token}` };

    // Girişli sipariş
    const mine = (
      await request(baseUrl)
        .post('/api/orders')
        .set(auth)
        .send(orderBody)
        .expect(201)
    ).body as OrderDto;

    const history = (
      await request(baseUrl).get('/api/me/orders').set(auth).expect(200)
    ).body as OrderDto[];
    expect(history.map((o) => o.id)).toEqual([mine.id, guest.id]);

    await request(baseUrl).get('/api/me/orders').expect(401);

    // Başka müşteri iptal edemez
    const other = (
      await request(baseUrl)
        .post('/api/auth/customer/signup')
        .send({ name: 'Diğer', phone: otherPhone, password: 'diger-12345' })
        .expect(201)
    ).body as CustomerAuthResponse;
    await request(baseUrl)
      .post(`/api/orders/${mine.id}/cancel`)
      .set({ Authorization: `Bearer ${other.token}` })
      .expect(404);

    const cancelled = (
      await request(baseUrl)
        .post(`/api/orders/${mine.id}/cancel`)
        .set(auth)
        .expect(200)
    ).body as OrderDto;
    expect(cancelled.status).toBe('CANCELLED');
    await request(baseUrl)
      .post(`/api/orders/${mine.id}/cancel`)
      .set(auth)
      .expect(400);

    // Geçersiz token ile sipariş reddedilir (sessizce misafire dönmez)
    await request(baseUrl)
      .post('/api/orders')
      .set({ Authorization: 'Bearer gecersiz' })
      .send(orderBody)
      .expect(401);

    await request(baseUrl)
      .post('/api/auth/customer/logout')
      .set(auth)
      .expect(200);
    await request(baseUrl).get('/api/auth/customer/me').set(auth).expect(401);
  });
});
