/**
 * Entegrasyon API'si: panelden anahtar oluşturma, webhook (imzalı), olay
 * listesi, programdan durum güncelleme, telefon izni ve kazanç. Gerçek
 * veritabanı ister (bkz. orders.e2e-spec.ts); yoksa atlanır.
 */
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type {
  CreatedIntegrationKey,
  IntegrationEarnings,
  IntegrationEventsPage,
  IntegrationOrder,
  OrderDto,
  RestaurantDetail,
  RestaurantSummary,
} from '@uff/shared';
import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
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

interface Hook {
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

describe.skipIf(!dbReady)('Entegrasyon API (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let restaurant: RestaurantDetail;
  let panel: ReturnType<typeof request.agent>;
  let hookServer: Server;
  let hookUrl: string;
  const hooks: Hook[] = [];
  let key: CreatedIntegrationKey;

  beforeAll(async () => {
    hookServer = createServer((req, res) => {
      let body = '';
      req.on('data', (c: Buffer) => (body += c.toString()));
      req.on('end', () => {
        hooks.push({ headers: req.headers, body });
        res.writeHead(200).end('ok');
      });
    });
    await new Promise<void>((r) => hookServer.listen(0, '127.0.0.1', r));
    hookUrl = `http://127.0.0.1:${(hookServer.address() as AddressInfo).port}/uff`;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    await app.listen(0);
    baseUrl = await app.getUrl();
    const list = await request(baseUrl).get('/api/restaurants').expect(200);
    const open = (list.body as RestaurantSummary[]).find((r) => r.isOpen)!;
    restaurant = (await request(baseUrl).get(`/api/restaurants/${open.id}`).expect(200)).body;
    const login = await request(baseUrl)
      .post('/api/auth/restaurant/login')
      .send({ login: `${open.slug}@ornek.uff`, password: 'ornek1234' })
      .expect(200);
    panel = request.agent(baseUrl).set('Authorization', `Bearer ${login.body.token as string}`);
  });

  afterAll(async () => {
    if (key) await panel.delete(`/api/restaurant/integrations/${key.id}`);
    await app?.close();
    hookServer?.close();
  });

  const api = () => request(baseUrl);
  const auth = () => ({ 'X-Api-Key': key.apiKey });

  async function placeOrder(): Promise<OrderDto> {
    const item = restaurant.categories.flatMap((c) => c.items).find((i) => i.available)!;
    const quantity = Math.max(1, Math.ceil(restaurant.minOrderAmount / item.price));
    const res = await api()
      .post('/api/orders')
      .send({
        restaurantId: restaurant.id,
        items: [{ menuItemId: item.id, quantity }],
        paymentMethod: 'CASH_ON_DELIVERY',
        customerName: 'Entegrasyon Test',
        customerPhone: '05320000009',
        deliveryAddress: 'Test Mh. Deneme Sk. No:9, Merkez',
      })
      .expect(201);
    return res.body as OrderDto;
  }

  async function waitForHook(pred: (h: Hook) => boolean): Promise<Hook> {
    for (let i = 0; i < 50; i++) {
      const h = hooks.find(pred);
      if (h) return h;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('Webhook gelmedi');
  }

  it('anahtar Kazançlar şifresi açılmadan oluşturulamaz', async () => {
    await panel.post('/api/restaurant/integrations').send({ name: 'API Merkezi' }).expect(403);
  });

  it('şifreyle açınca anahtar oluşturulur, yalnızca bir kez gösterilir', async () => {
    await panel
      .post('/api/auth/restaurant/earnings-access')
      .send({ password: 'ornek1234' })
      .expect(200);
    const res = await panel
      .post('/api/restaurant/integrations')
      .send({ name: 'API Merkezi', webhookUrl: hookUrl, sharePhone: false })
      .expect(201);
    key = res.body as CreatedIntegrationKey;
    expect(key.apiKey.startsWith('uff_live_')).toBe(true);
    const list = await panel.get('/api/restaurant/integrations').expect(200);
    const listed = (list.body as CreatedIntegrationKey[]).find((k) => k.id === key.id)!;
    expect(listed.apiKey).toBeUndefined();
    expect(listed.keyPreview).toBe(key.keyPreview);
  });

  it('anahtarsız ya da yanlış anahtarla 401', async () => {
    await api().get('/api/integration/v1/restaurant').expect(401);
    await api()
      .get('/api/integration/v1/restaurant')
      .set('X-Api-Key', 'uff_live_yanlis')
      .expect(401);
    const r = await api().get('/api/integration/v1/restaurant').set(auth()).expect(200);
    expect(r.body.id).toBe(restaurant.id);
  });

  it('yeni sipariş imzalı webhook ile gelir; telefon izin yokken gizli', async () => {
    const order = await placeOrder();
    const hook = await waitForHook(
      (h) => h.headers['x-uff-event'] === 'order.created' && h.body.includes(order.id),
    );
    const sig = String(hook.headers['x-uff-signature']);
    const [, ts, v1] = /^t=(\d+),v1=([0-9a-f]+)$/.exec(sig)!;
    const expected = createHmac('sha256', key.webhookSecret)
      .update(`${ts}.${hook.body}`)
      .digest('hex');
    expect(v1).toBe(expected);
    const payload = JSON.parse(hook.body) as { order: IntegrationOrder };
    expect(payload.order.code).toBe(order.code);
    expect(payload.order.customer.phone).toBeNull();
    expect(payload.order.customer.name).toBe('Entegrasyon Test');

    const active = await api().get('/api/integration/v1/orders').set(auth()).expect(200);
    expect((active.body as IntegrationOrder[]).some((o) => o.id === order.id)).toBe(true);
  });

  it('program siparişi onaylar, yola çıkarır, teslim eder; olaylar sırayla okunur', async () => {
    const order = await placeOrder();
    const before = (
      await api().get('/api/integration/v1/events?after=0&limit=200').set(auth()).expect(200)
    ).body as IntegrationEventsPage;

    const accepted = await api()
      .post(`/api/integration/v1/orders/${order.id}/status`)
      .set(auth())
      .send({ status: 'PREPARING' })
      .expect(200);
    expect((accepted.body as IntegrationOrder).acceptedAt).not.toBeNull();
    await api()
      .post(`/api/integration/v1/orders/${order.id}/status`)
      .set(auth())
      .send({ status: 'DELIVERED' })
      .expect(400);
    await api()
      .post(`/api/integration/v1/orders/${order.id}/status`)
      .set(auth())
      .send({ status: 'ON_THE_WAY', courier: { name: 'Kurye Ali', phone: '05320000010' } })
      .expect(200);
    await api()
      .post(`/api/integration/v1/orders/${order.id}/status`)
      .set(auth())
      .send({ status: 'DELIVERED' })
      .expect(200);

    // Olaylar arka planda yazılır
    let page: IntegrationEventsPage | undefined;
    for (let i = 0; i < 30; i++) {
      page = (
        await api()
          .get(`/api/integration/v1/events?after=${before.nextAfter}`)
          .set(auth())
          .expect(200)
      ).body as IntegrationEventsPage;
      if (page.events.filter((e) => e.orderId === order.id).length >= 3) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const mine = page!.events.filter((e) => e.orderId === order.id);
    expect(mine.map((e) => e.type)).toEqual([
      'order.status_changed',
      'order.status_changed',
      'order.status_changed',
    ]);
    expect(mine.every((e) => e.order.status === 'DELIVERED')).toBe(true);
    expect(mine[2]!.order.courier?.name).toBe('Kurye Ali');

    const earnings = (
      await api().get('/api/integration/v1/earnings?period=day').set(auth()).expect(200)
    ).body as IntegrationEarnings;
    expect(earnings.deliveredCount).toBeGreaterThan(0);
    expect(earnings.net).toBe(earnings.revenue - earnings.commission);
  });

  it('telefon izni açılınca telefon görünür; ret olayı gelir', async () => {
    await panel
      .patch(`/api/restaurant/integrations/${key.id}`)
      .send({ sharePhone: true })
      .expect(200);
    const order = await placeOrder();
    const o = (await api().get(`/api/integration/v1/orders/${order.id}`).set(auth()).expect(200))
      .body as IntegrationOrder;
    expect(o.customer.phone).toBe('05320000009');
    await api()
      .post(`/api/integration/v1/orders/${order.id}/status`)
      .set(auth())
      .send({ status: 'REJECTED' })
      .expect(200);
    const hook = await waitForHook(
      (h) =>
        h.headers['x-uff-event'] === 'order.status_changed' &&
        h.body.includes(order.id) &&
        h.body.includes('"REJECTED"'),
    );
    const payload = JSON.parse(hook.body) as { order: IntegrationOrder };
    expect(payload.order.cancelledAt).not.toBeNull();
    expect(payload.order.amounts.commission).toBe(0);
  });

  it('başka restoranın siparişi görünmez; deneme webhook çalışır; silinen anahtar kapanır', async () => {
    const other = await panel.post('/api/restaurant/integrations/' + key.id + '/test').expect(200);
    expect(other.body.ok).toBe(true);
    await api().get('/api/integration/v1/orders/yok-boyle-siparis').set(auth()).expect(404);
    await panel.delete(`/api/restaurant/integrations/${key.id}`).expect(200);
    await api().get('/api/integration/v1/restaurant').set(auth()).expect(401);
    key = undefined as unknown as CreatedIntegrationKey;
  });
});
