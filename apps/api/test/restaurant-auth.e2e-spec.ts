/**
 * Restoran kaydı ve girişi: kayıt olan restoran hemen müşteri listesinde
 * görünür; panel uçları yalnızca kendi restoranına izin verir. Gerçek
 * veritabanı ister (bkz. orders.e2e-spec.ts); yoksa atlanır.
 */
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type {
  PanelMenu,
  RestaurantAuthResponse,
  RestaurantSessionDto,
  RestaurantSummary,
  RestaurantTerms,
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

describe.skipIf(!dbReady)('Restoran kaydı ve girişi (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  const stamp = Date.now().toString().slice(-8);
  const email = `test-${stamp}@ornek.test`;
  const ownerPhone = `0559${stamp.slice(-7)}`;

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
    // Test restoranını temizle
    const user = await prisma?.user.findUnique({
      where: { email },
      select: { id: true, restaurantId: true },
    });
    if (user) {
      await prisma.user.delete({ where: { id: user.id } });
      if (user.restaurantId) {
        await prisma.menuItem.deleteMany({
          where: { restaurantId: user.restaurantId },
        });
        await prisma.restaurant.delete({ where: { id: user.restaurantId } });
      }
    }
    await app?.close();
  });

  it('kayıt olan restoran hemen listelenir, şifreyle girer, yalnızca kendi verisine erişir', async () => {
    const terms = (
      await request(baseUrl).get('/api/auth/restaurant/terms').expect(200)
    ).body as RestaurantTerms;
    expect(terms.commissionPercent).toBeGreaterThanOrEqual(0);
    expect(terms.sections.length).toBeGreaterThan(0);

    const signup = {
      ownerName: 'Deneme Yetkili',
      ownerPhone,
      email: email.toUpperCase(),
      password: 'gizli-sifre-1',
      restaurantName: `Test Döner ${stamp}`,
      address: 'Test Mh. Deneme Cd. No:5, Merkez / Isparta',
      restaurantPhone: '0246 123 45 67',
      cuisines: ['Döner'],
      acceptTerms: false,
      termsVersion: terms.version,
    };

    // Şartlar kabul edilmeden kayıt olmaz
    const noTerms = await request(baseUrl)
      .post('/api/auth/restaurant/signup')
      .send(signup)
      .expect(400);
    expect(noTerms.body.message).toMatch(/şartları kabul/);

    const created = (
      await request(baseUrl)
        .post('/api/auth/restaurant/signup')
        .send({ ...signup, acceptTerms: true })
        .expect(201)
    ).body as RestaurantAuthResponse;
    expect(created.token).toBeTruthy();
    expect(created.owner.email).toBe(email);
    expect(created.restaurant.phone).toBe('02461234567');
    expect(created.restaurant.isOpen).toBe(false);
    expect(created.commissionPercent).toBe(terms.commissionPercent);
    const id = created.restaurant.id;

    // Müşteri listesinde hemen görünür
    const list = (await request(baseUrl).get('/api/restaurants').expect(200))
      .body as RestaurantSummary[];
    expect(list.some((r) => r.id === id)).toBe(true);

    // Aynı e-postayla ikinci kayıt olmaz
    await request(baseUrl)
      .post('/api/auth/restaurant/signup')
      .send({ ...signup, acceptTerms: true, ownerPhone: '05591111111' })
      .expect(409);

    // Giriş: yanlış şifre, e-posta ve telefonla doğru şifre
    await request(baseUrl)
      .post('/api/auth/restaurant/login')
      .send({ login: email, password: 'yanlis-sifre' })
      .expect(401);
    const byPhone = (
      await request(baseUrl)
        .post('/api/auth/restaurant/login')
        .send({ login: ownerPhone, password: 'gizli-sifre-1' })
        .expect(200)
    ).body as RestaurantAuthResponse;
    expect(byPhone.restaurant.id).toBe(id);

    const auth = { Authorization: `Bearer ${byPhone.token}` };
    const me = (
      await request(baseUrl)
        .get('/api/auth/restaurant/me')
        .set(auth)
        .expect(200)
    ).body as RestaurantSessionDto;
    expect(me.restaurant.id).toBe(id);

    // Giriş yapmadan panel uçları kapalı
    await request(baseUrl).get(`/api/restaurants/${id}/menu`).expect(401);
    await request(baseUrl)
      .patch(`/api/restaurants/${id}`)
      .send({ isOpen: true })
      .expect(401);

    // Kendi menüsünü kurar
    const cat = (
      await request(baseUrl)
        .post(`/api/restaurants/${id}/menu/categories`)
        .set(auth)
        .send({ name: 'Dürümler' })
        .expect(201)
    ).body as { id: string };
    await request(baseUrl)
      .post(`/api/restaurants/${id}/menu/items`)
      .set(auth)
      .send({ name: 'Tavuk Dürüm', price: 15000, categoryId: cat.id })
      .expect(201);
    const menu = (
      await request(baseUrl).get(`/api/restaurants/${id}/menu`).set(auth)
    ).body as PanelMenu;
    expect(menu.items).toHaveLength(1);

    // Başka restoranın verisine erişemez
    const other = list.find((r) => r.id !== id)!;
    await request(baseUrl)
      .get(`/api/restaurants/${other.id}/menu`)
      .set(auth)
      .expect(403);
    await request(baseUrl)
      .patch(`/api/restaurants/${other.id}`)
      .set(auth)
      .send({ isOpen: false })
      .expect(403);
    await request(baseUrl)
      .get(`/api/restaurants/${other.id}/earnings`)
      .set(auth)
      .expect(403);
    const otherMenu = (
      await request(baseUrl).get(`/api/restaurants/${other.id}`).expect(200)
    ).body as { categories: { id: string; items: { id: string }[] }[] };
    const otherItem = otherMenu.categories.flatMap((c) => c.items)[0];
    if (otherItem)
      await request(baseUrl)
        .patch(`/api/menu/items/${otherItem.id}`)
        .set(auth)
        .send({ available: false })
        .expect(404);

    // Çıkış yapınca token geçersiz
    await request(baseUrl)
      .post('/api/auth/restaurant/logout')
      .set(auth)
      .expect(200);
    await request(baseUrl).get('/api/auth/restaurant/me').set(auth).expect(401);
  });
});
