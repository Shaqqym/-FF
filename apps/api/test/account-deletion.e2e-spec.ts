/**
 * App Store hazırlığı: uygulama içinden hesap silme ve yalnızca test
 * hesaplarına görünen test restoranı. Gerçek veritabanı ister; yoksa atlanır.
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
import { identityHash } from '../src/account/deleted-identity.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

let dbReady = false;
try {
  const probe = new PrismaService();
  dbReady = (await probe.restaurant.count()) > 0;
  await probe.$disconnect();
} catch {
  dbReady = false;
}

describe.skipIf(!dbReady)('Hesap silme ve test restoranı (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  const stamp = Date.now().toString().slice(-7);
  const phone = `0554${stamp}`;
  const testerPhone = `0553${stamp}`;
  const slug = `test-mutfak-${stamp}`;
  const userIds: string[] = [];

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
      where: {
        OR: [{ phone: { in: [phone, testerPhone] } }, { id: { in: userIds } }],
      },
      select: { id: true },
    });
    for (const u of users ?? []) {
      await prisma.order.deleteMany({ where: { customerId: u.id } });
      await prisma.user.delete({ where: { id: u.id } });
    }
    const r = await prisma?.restaurant.findUnique({ where: { slug } });
    if (r) {
      await prisma.order.deleteMany({ where: { restaurantId: r.id } });
      await prisma.menuItem.deleteMany({ where: { restaurantId: r.id } });
      await prisma.restaurant.delete({ where: { id: r.id } });
    }
    await prisma?.deletedIdentity.deleteMany({
      where: { hash: { in: [identityHash('phone', phone)] } },
    });
    await app?.close();
  });

  const signup = async (p: string) =>
    (
      await request(baseUrl)
        .post('/api/auth/customer/signup')
        .send({ name: 'Silme Deneme', phone: p, password: 'gizli1234' })
        .expect(201)
    ).body as CustomerAuthResponse;

  const list = async (token?: string) =>
    (
      await request(baseUrl)
        .get('/api/restaurants?city=isparta')
        .set(token ? { Authorization: `Bearer ${token}` } : {})
        .expect(200)
    ).body as RestaurantSummary[];

  it('test restoranı yalnızca test hesabına görünür ve yalnızca o sipariş verebilir', async () => {
    const city = await prisma.city.findFirstOrThrow({
      where: { slug: 'isparta' },
    });
    const restaurant = await prisma.restaurant.create({
      data: {
        slug,
        name: 'Test Mutfağı',
        address: 'Deneme, Isparta',
        cityId: city.id,
        isOpen: true,
        testOnly: true,
        menuItems: { create: { name: 'Çorba', price: 10000 } },
      },
      include: { menuItems: true },
    });
    const normal = await signup(phone);
    const tester = await signup(testerPhone);
    await prisma.user.update({
      where: { id: tester.customer.id },
      data: { isTester: true },
    });

    expect((await list()).some((r) => r.id === restaurant.id)).toBe(false);
    expect((await list(normal.token)).some((r) => r.id === restaurant.id)).toBe(
      false,
    );
    expect((await list(tester.token)).some((r) => r.id === restaurant.id)).toBe(
      true,
    );
    // Geçersiz token listeyi bozmaz
    expect((await list('gecersiz-token')).length).toBeGreaterThan(0);

    const body = {
      restaurantId: restaurant.id,
      items: [{ menuItemId: restaurant.menuItems[0]!.id, quantity: 1 }],
      paymentMethod: 'CASH_ON_DELIVERY',
      customerName: 'Silme Deneme',
      deliveryAddress: 'Test Mh. Deneme Sk. No:3, Merkez / Isparta',
    };
    await request(baseUrl)
      .post('/api/orders')
      .set({ Authorization: `Bearer ${normal.token}` })
      .send({ ...body, customerPhone: phone })
      .expect(404);
    await request(baseUrl)
      .post('/api/orders')
      .set({ Authorization: `Bearer ${tester.token}` })
      .send({ ...body, customerPhone: testerPhone })
      .expect(201);
  });

  it('hesap silinir: devam eden sipariş varken olmaz, sonra kişisel bilgiler silinir', async () => {
    const login = (
      await request(baseUrl)
        .post('/api/auth/customer/login')
        .send({ phone, password: 'gizli1234' })
        .expect(200)
    ).body as CustomerAuthResponse;
    const auth = { Authorization: `Bearer ${login.token}` };
    userIds.push(login.customer.id);

    const open = (await list()).find((r) => r.isOpen)!;
    const detail = (
      await request(baseUrl).get(`/api/restaurants/${open.id}`).expect(200)
    ).body as RestaurantDetail;
    const item = detail.categories
      .flatMap((c) => c.items)
      .find((i) => i.available)!;
    const order = (
      await request(baseUrl)
        .post('/api/orders')
        .set(auth)
        .send({
          restaurantId: open.id,
          items: [
            {
              menuItemId: item.id,
              quantity: Math.max(
                1,
                Math.ceil(detail.minOrderAmount / item.price),
              ),
            },
          ],
          paymentMethod: 'CASH_ON_DELIVERY',
          customerName: 'Silme Deneme',
          customerPhone: phone,
          deliveryAddress: 'Gizli Mh. Özel Sk. No:7, Merkez / Isparta',
          deliveryArea: detail.deliveryAreas[0],
        })
        .expect(201)
    ).body as OrderDto;

    await request(baseUrl)
      .post('/api/auth/customer/delete-account')
      .set(auth)
      .send({ password: 'gizli1234' })
      .expect(409);
    await request(baseUrl)
      .post(`/api/orders/${order.id}/cancel`)
      .set(auth)
      .expect(200);

    await request(baseUrl)
      .post('/api/auth/customer/delete-account')
      .send({ password: 'gizli1234' })
      .expect(401);
    await request(baseUrl)
      .post('/api/auth/customer/delete-account')
      .set(auth)
      .send({ password: 'yanlis-sifre' })
      .expect(400);
    await request(baseUrl)
      .post('/api/auth/customer/delete-account')
      .set(auth)
      .send({ password: 'gizli1234' })
      .expect(200);

    // Oturum kapandı, giriş yapılamaz
    await request(baseUrl).get('/api/auth/customer/me').set(auth).expect(401);
    await request(baseUrl)
      .post('/api/auth/customer/login')
      .send({ phone, password: 'gizli1234' })
      .expect(401);

    // Sipariş kaydı kalır ama kişisel bilgiler silinir
    const kept = await prisma.order.findUniqueOrThrow({
      where: { id: order.id },
    });
    expect(kept.customerName).toBe('Silinmiş hesap');
    expect(kept.customerPhone).toBe('');
    expect(kept.deliveryAddress).not.toContain('Gizli');
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: login.customer.id },
    });
    expect(user).toMatchObject({ name: null, email: null, passwordHash: null });
    expect(user.deletedAt).not.toBeNull();
    expect(user.phone).not.toBe(phone);

    // Aynı numarayla sıfırdan yeni hesap açılabilir; eski siparişler gelmez
    const fresh = await signup(phone);
    expect(fresh.customer.id).not.toBe(login.customer.id);
    const history = (
      await request(baseUrl)
        .get('/api/me/orders')
        .set({ Authorization: `Bearer ${fresh.token}` })
        .expect(200)
    ).body as OrderDto[];
    expect(history).toHaveLength(0);

    // Silinen numara düz değil, özet olarak saklanır; yeni hesap kampanyasız
    const trace = await prisma.deletedIdentity.findMany({
      where: { hash: identityHash('phone', phone) },
    });
    expect(trace).toHaveLength(1);
    expect(trace[0]!.hash).not.toContain(phone.slice(1));
    expect(fresh.customer.campaignsBlocked).toBe(true);
    const freshOrder = (
      await request(baseUrl)
        .post('/api/orders')
        .set({ Authorization: `Bearer ${fresh.token}` })
        .send({
          restaurantId: open.id,
          items: [
            {
              menuItemId: item.id,
              quantity: Math.max(1, Math.ceil(detail.minOrderAmount / item.price)),
            },
          ],
          paymentMethod: 'CASH_ON_DELIVERY',
          customerName: 'Yeni Hesap',
          customerPhone: phone,
          deliveryAddress: 'Yeni Mh. Deneme Sk. No:1, Merkez / Isparta',
          deliveryArea: detail.deliveryAreas[0],
        })
        .expect(201)
    ).body as OrderDto;
    expect(freshOrder.campaignDiscount ?? 0).toBe(0);
    expect(freshOrder.deliveryFeeWaived ?? 0).toBe(0);
    await request(baseUrl)
      .post(`/api/orders/${freshOrder.id}/cancel`)
      .set({ Authorization: `Bearer ${fresh.token}` })
      .expect(200);

    // Başka bir numara kampanyalardan yararlanır
    const other = await signup(testerPhone.replace(/^0553/, '0552'));
    userIds.push(other.customer.id);
    expect(other.customer.campaignsBlocked).toBe(false);
  });
});
