/**
 * Fotoğraf yükleme: restoran kapağı ve menü ürünü. Gerçek veritabanı ister
 * (bkz. orders.e2e-spec.ts); yoksa atlanır.
 */
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type {
  PanelMenu,
  PanelMenuItem,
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

// 1x1 PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe.skipIf(!dbReady)('Fotoğraflar (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let restaurant: RestaurantSummary;
  let other: RestaurantSummary;
  let token: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    await app.listen(0);
    baseUrl = await app.getUrl();
    const list = (await request(baseUrl).get('/api/restaurants').expect(200))
      .body as RestaurantSummary[];
    restaurant = list[0]!;
    other = list[1]!;
    const login = await request(baseUrl)
      .post('/api/auth/restaurant/login')
      .send({ login: `${restaurant.slug}@ornek.uff`, password: 'ornek1234' })
      .expect(200);
    token = login.body.token as string;
  });

  afterAll(async () => {
    await app?.close();
  });

  const put = (path: string, body: Buffer, type = 'image/png') =>
    request(baseUrl)
      .put(`/api${path}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', type)
      .send(body);

  it('örnek restoranların kapak fotoğrafı var ve sunuluyor', async () => {
    expect(restaurant.imageUrl).toMatch(/^\/api\/images\//);
    const res = await request(baseUrl).get(restaurant.imageUrl!).expect(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['cache-control']).toContain('immutable');
  });

  it('kapak fotoğrafı değiştirilir, eskisi silinir, kaldırılabilir', async () => {
    const old = restaurant.imageUrl;
    const res = await put(`/restaurants/${restaurant.id}/image`, PNG).expect(
      200,
    );
    const updated = res.body as RestaurantSummary;
    expect(updated.imageUrl).toMatch(/^\/api\/images\//);
    expect(updated.imageUrl).not.toBe(old);
    const img = await request(baseUrl).get(updated.imageUrl!).expect(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(Buffer.compare(img.body as Buffer, PNG)).toBe(0);
    if (old) await request(baseUrl).get(old).expect(404);

    const removed = await request(baseUrl)
      .delete(`/api/restaurants/${restaurant.id}/image`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect((removed.body as RestaurantSummary).imageUrl).toBeNull();
    await request(baseUrl).get(updated.imageUrl!).expect(404);
  });

  it('fotoğraf olmayan dosya ve başka restoran reddedilir', async () => {
    await put(
      `/restaurants/${restaurant.id}/image`,
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      'image/svg+xml',
    ).expect(400);
    await put(
      `/restaurants/${restaurant.id}/image`,
      PNG,
      'application/json',
    ).expect((r) => expect(r.status).toBeGreaterThanOrEqual(400));
    await put(`/restaurants/${other.id}/image`, PNG).expect(403);
    await request(baseUrl)
      .put(`/api/restaurants/${restaurant.id}/image`)
      .set('Content-Type', 'image/png')
      .send(PNG)
      .expect(401);
  });

  it('menü ürününe fotoğraf eklenir ve müşteri menüsünde görünür', async () => {
    const menu = (
      await request(baseUrl)
        .get(`/api/restaurants/${restaurant.id}/menu`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200)
    ).body as PanelMenu;
    const item = menu.items[0]!;
    const res = await put(`/menu/items/${item.id}/image`, PNG).expect(200);
    const updated = res.body as PanelMenuItem;
    expect(updated.imageUrl).toMatch(/^\/api\/images\//);

    const detail = (
      await request(baseUrl)
        .get(`/api/restaurants/${restaurant.id}`)
        .expect(200)
    ).body as RestaurantDetail;
    const shown = detail.categories
      .flatMap((c) => c.items)
      .find((i) => i.id === item.id);
    expect(shown?.imageUrl).toBe(updated.imageUrl);

    const otherMenu = (
      await request(baseUrl).get(`/api/restaurants/${other.id}`).expect(200)
    ).body as RestaurantDetail;
    const otherItem = otherMenu.categories.flatMap((c) => c.items)[0]!;
    await put(`/menu/items/${otherItem.id}/image`, PNG).expect(404);

    const removed = await request(baseUrl)
      .delete(`/api/menu/items/${item.id}/image`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect((removed.body as PanelMenuItem).imageUrl).toBeNull();
  });
});
