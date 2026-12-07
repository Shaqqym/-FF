/**
 * Restoran paneli uçları: onay → hazırlanıyor → yolda → teslim akışı,
 * günlük geçmiş, kazanç raporu, menü ve ayarlar. Gerçek veritabanı ister
 * (bkz. orders.e2e-spec.ts); yoksa atlanır.
 */
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import {
  trDateKey,
  type EarningsReport,
  type OrderDto,
  type PanelMenu,
  type PanelMenuCategory,
  type PanelMenuItem,
  type RestaurantDetail,
  type RestaurantSummary,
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

describe.skipIf(!dbReady)('Restoran paneli (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let restaurant: RestaurantDetail;
  /** Restoranın deneme hesabıyla giriş yapılmış istemci */
  let panel: ReturnType<typeof request.agent>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    await app.listen(0);
    baseUrl = await app.getUrl();
    const list = await request(baseUrl).get('/api/restaurants').expect(200);
    const open = (list.body as RestaurantSummary[]).find((r) => r.isOpen)!;
    restaurant = (
      await request(baseUrl).get(`/api/restaurants/${open.id}`).expect(200)
    ).body;
    const login = await request(baseUrl)
      .post('/api/auth/restaurant/login')
      .send({ login: `${open.slug}@ornek.uff`, password: 'ornek1234' })
      .expect(200);
    panel = request
      .agent(baseUrl)
      .set('Authorization', `Bearer ${login.body.token as string}`);
  });

  afterAll(async () => {
    await app?.close();
  });

  async function placeOrder(): Promise<OrderDto> {
    const item = restaurant.categories
      .flatMap((c) => c.items)
      .find((i) => i.available)!;
    const quantity = Math.max(
      1,
      Math.ceil(restaurant.minOrderAmount / item.price),
    );
    const res = await request(baseUrl)
      .post('/api/orders')
      .send({
        restaurantId: restaurant.id,
        items: [{ menuItemId: item.id, quantity }],
        paymentMethod: 'CASH_ON_DELIVERY',
        customerName: 'Panel Test',
        customerPhone: '05320000002',
        deliveryAddress: 'Test Mh. Deneme Sk. No:2, Merkez',
      })
      .expect(201);
    return res.body as OrderDto;
  }

  const setStatus = (id: string, status: string) =>
    panel.patch(`/api/orders/${id}/status`).send({ status });

  it('onaylanan sipariş doğrudan hazırlanır, teslim edilince kazanca ve geçmişe girer', async () => {
    const today = trDateKey();
    const before = (
      await panel
        .get(`/api/restaurants/${restaurant.id}/earnings?period=day`)
        .expect(200)
    ).body as EarningsReport;

    const order = await placeOrder();
    expect(order.restaurant.address).toBe(restaurant.address);
    await setStatus(order.id, 'PREPARING').expect(200);
    await setStatus(order.id, 'ON_THE_WAY').expect(200);
    const delivered = (await setStatus(order.id, 'DELIVERED').expect(200))
      .body as OrderDto;
    expect(delivered.deliveredAt).not.toBeNull();

    const history = (
      await panel
        .get(
          `/api/restaurants/${restaurant.id}/orders?scope=history&date=${today}`,
        )
        .expect(200)
    ).body as OrderDto[];
    expect(history.some((o) => o.id === order.id)).toBe(true);

    for (const period of ['day', 'week', 'month']) {
      const after = (
        await panel
          .get(`/api/restaurants/${restaurant.id}/earnings?period=${period}`)
          .expect(200)
      ).body as EarningsReport;
      expect(after.orderCount).toBeGreaterThanOrEqual(1);
      if (period === 'day') {
        expect(after.startDate).toBe(today);
        expect(after.orderCount).toBe(before.orderCount + 1);
        expect(after.total).toBe(before.total + order.total);
      }
    }

    await panel
      .get(`/api/restaurants/${restaurant.id}/earnings?date=07-12-2026`)
      .expect(400);
  });

  it('menü: kategori ve ürün eklenir, düzenlenir, silinir', async () => {
    const base = `/api/restaurants/${restaurant.id}/menu`;
    const cat = (
      await panel
        .post(`${base}/categories`)
        .send({ name: 'Test Tatlılar' })
        .expect(201)
    ).body as PanelMenuCategory;

    const bad = await panel
      .post(`${base}/items`)
      .send({ name: '', price: 100 })
      .expect(400);
    expect(bad.body.message).toBe('Ürün adı gerekli');

    const item = (
      await panel
        .post(`${base}/items`)
        .send({ name: 'Test Künefe', price: 18000, categoryId: cat.id })
        .expect(201)
    ).body as PanelMenuItem;
    expect(item.available).toBe(true);

    const updated = (
      await panel
        .patch(`/api/menu/items/${item.id}`)
        .send({ price: 19000, available: false })
        .expect(200)
    ).body as PanelMenuItem;
    expect(updated).toMatchObject({ price: 19000, available: false });

    let menu = (await panel.get(base).expect(200)).body as PanelMenu;
    expect(menu.items.find((i) => i.id === item.id)?.available).toBe(false);

    await panel.delete(`/api/menu/items/${item.id}`).expect(200);
    await panel.delete(`/api/menu/categories/${cat.id}`).expect(200);
    menu = (await panel.get(base).expect(200)).body as PanelMenu;
    expect(menu.items.some((i) => i.id === item.id)).toBe(false);
    expect(menu.categories.some((c) => c.id === cat.id)).toBe(false);
  });

  it('ayarlar güncellenir', async () => {
    const original = restaurant;
    try {
      const res = (
        await panel
          .patch(`/api/restaurants/${restaurant.id}`)
          .send({ phone: '0246 123 45 67', etaMinutes: 40, deliveryFee: 2500 })
          .expect(200)
      ).body as RestaurantSummary;
      expect(res).toMatchObject({
        phone: '02461234567',
        etaMinutes: 40,
        deliveryFee: 2500,
        name: original.name,
        description: original.description,
      });
      await panel
        .patch(`/api/restaurants/${restaurant.id}`)
        .send({ etaMinutes: 1 })
        .expect(400);
    } finally {
      await panel
        .patch(`/api/restaurants/${restaurant.id}`)
        .send({
          phone: original.phone,
          etaMinutes: original.etaMinutes,
          deliveryFee: original.deliveryFee,
        })
        .expect(200);
    }
  });
});
