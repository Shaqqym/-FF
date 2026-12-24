/**
 * Yeni özellikler: kampanya indirimi, sürpriz paket, puanla ödeme ve iade,
 * geri sayım alanları, bulmaca, değerlendirme ve restoran cevabı.
 * Gerçek veritabanı ister (bkz. orders.e2e-spec.ts); yoksa atlanır.
 */
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { GAME_WIN_POINTS } from '@uff/shared';
import type {
  CampaignDto,
  CustomerAuthResponse,
  GameStateDto,
  OrderDto,
  RestaurantDetail,
  RestaurantSummary,
  ReviewsPage,
  SurprisePackageDto,
  PointsDto,
} from '@uff/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { GAME_WORDS } from '../src/growth/words.js';

let dbReady = false;
try {
  const probe = new PrismaService();
  dbReady = (await probe.restaurant.count()) > 0;
  await probe.$disconnect();
} catch {
  dbReady = false;
}

describe.skipIf(!dbReady)('Cüzdan, kampanya, paket, yorum (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let restaurant: RestaurantDetail;
  let panel: ReturnType<typeof request.agent>;
  let customer: ReturnType<typeof request.agent>;
  let customerId: string;
  const phone = `0556${Date.now().toString().slice(-7)}`;
  const created: { campaigns: string[]; packages: string[] } = {
    campaigns: [],
    packages: [],
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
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
    panel = request
      .agent(baseUrl)
      .set('Authorization', `Bearer ${login.body.token as string}`);
    await panel
      .patch(`/api/restaurants/${open.id}`)
      .send({ busyExtraMinutes: 0, prepMinutes: 15 })
      .expect(200);
    const signup = (
      await request(baseUrl)
        .post('/api/auth/customer/signup')
        .send({ name: 'Oyun Test', phone, password: 'oyun-12345' })
        .expect(201)
    ).body as CustomerAuthResponse;
    customerId = signup.customer.id;
    customer = request
      .agent(baseUrl)
      .set('Authorization', `Bearer ${signup.token}`);
    restaurant = (
      await request(baseUrl).get(`/api/restaurants/${open.id}`).expect(200)
    ).body;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.order.deleteMany({ where: { customerId } });
      await prisma.user.deleteMany({ where: { id: customerId } });
      await prisma.campaign.deleteMany({
        where: { id: { in: created.campaigns } },
      });
      await prisma.surprisePackage.deleteMany({
        where: { id: { in: created.packages } },
      });
      if (restaurant)
        await prisma.restaurant.update({
          where: { id: restaurant.id },
          data: { busyExtraMinutes: 0 },
        });
    }
    await app?.close();
  });

  const orderBody = (extra: object) => ({
    restaurantId: restaurant.id,
    paymentMethod: 'CASH_ON_DELIVERY',
    customerName: 'Oyun Test',
    customerPhone: phone,
    deliveryAddress: 'Test Mh. Deneme Sk. No:9, Merkez / Isparta',
    ...extra,
  });

  it('kampanya + yoğun mod sipariş tutarına ve sürelerine yansır', async () => {
    const item = restaurant.categories
      .flatMap((c) => c.items)
      .find((i) => i.available)!;
    const qty = Math.max(2, Math.ceil(restaurant.minOrderAmount / item.price));
    const campaign = (
      await panel
        .post(`/api/restaurants/${restaurant.id}/campaigns`)
        .send({ title: 'Test %10', type: 'PERCENT', value: 10 })
        .expect(201)
    ).body as CampaignDto;
    created.campaigns.push(campaign.id);
    const live = (await request(baseUrl).get('/api/campaigns').expect(200))
      .body as CampaignDto[];
    expect(live.some((c) => c.id === campaign.id && c.restaurantName)).toBe(
      true,
    );

    await panel
      .patch(`/api/restaurants/${restaurant.id}`)
      .send({ busyExtraMinutes: 20 })
      .expect(200);

    const order = (
      await customer
        .post('/api/orders')
        .send(orderBody({ items: [{ menuItemId: item.id, quantity: qty }] }))
        .expect(201)
    ).body as OrderDto;
    const subtotal = item.price * qty;
    expect(order.campaignDiscount).toBe(Math.round(subtotal / 10));
    expect(order.total).toBe(
      subtotal + order.deliveryFee - order.campaignDiscount,
    );
    expect(order.etaMinutes).toBe(restaurant.etaMinutes + 20);
    expect(order.prepMinutes).toBe(15 + 20);

    const preparing = (
      await panel
        .patch(`/api/orders/${order.id}/status`)
        .send({ status: 'PREPARING' })
        .expect(200)
    ).body as OrderDto;
    expect(preparing.preparingAt).not.toBeNull();
    await panel
      .patch(`/api/restaurants/${restaurant.id}`)
      .send({ busyExtraMinutes: 0 })
      .expect(200);
    await panel
      .patch(`/api/campaigns/${campaign.id}`)
      .send({ active: false })
      .expect(200);
  });

  it('sürpriz paket: adet düşer, tükenince satılmaz, iptalde geri gelir', async () => {
    const pkg = (
      await panel
        .post(`/api/restaurants/${restaurant.id}/surprise-packages`)
        .send({
          size: 'MEDIUM',
          title: 'Akşam paketi',
          originalPrice: 30000,
          price: Math.max(restaurant.minOrderAmount, 12000),
          quantity: 2,
          durationMinutes: 60,
        })
        .expect(201)
    ).body as SurprisePackageDto;
    created.packages.push(pkg.id);
    const live = (
      await request(baseUrl).get('/api/surprise-packages').expect(200)
    ).body as SurprisePackageDto[];
    expect(live.find((p) => p.id === pkg.id)?.remaining).toBe(2);

    const order = (
      await customer
        .post('/api/orders')
        .send(
          orderBody({
            items: [],
            surprisePackages: [{ packageId: pkg.id, quantity: 2 }],
          }),
        )
        .expect(201)
    ).body as OrderDto;
    expect(order.items[0]?.surprisePackageId).toBe(pkg.id);
    expect(order.subtotal).toBe(pkg.price * 2);

    const soldOut = await customer
      .post('/api/orders')
      .send(
        orderBody({
          items: [],
          surprisePackages: [{ packageId: pkg.id, quantity: 1 }],
        }),
      )
      .expect(400);
    expect(soldOut.body.message).toContain('tükendi');

    await customer.post(`/api/orders/${order.id}/cancel`).expect(200);
    const after = await prisma.surprisePackage.findUnique({
      where: { id: pkg.id },
    });
    expect(after?.remaining).toBe(2);
  });

  it('bulmaca kazanınca 10 ÜFFpara; 100 puanla sipariş ödenir, iptalde iade', async () => {
    const item = restaurant.categories
      .flatMap((c) => c.items)
      .find((i) => i.available)!;
    const qty = Math.max(1, Math.ceil(restaurant.minOrderAmount / item.price));
    const order = (
      await customer
        .post('/api/orders')
        .send(orderBody({ items: [{ menuItemId: item.id, quantity: qty }] }))
        .expect(201)
    ).body as OrderDto;

    // Teslim edilmeden bulmaca açılmaz
    await customer.post(`/api/me/orders/${order.id}/game/start`).expect(400);
    for (const status of ['PREPARING', 'ON_THE_WAY', 'DELIVERED'])
      await panel
        .patch(`/api/orders/${order.id}/status`)
        .send({ status })
        .expect(200);

    const game = (
      await customer.post(`/api/me/orders/${order.id}/game/start`).expect(200)
    ).body as GameStateDto;
    expect(game.status).toBe('PLAYING');
    expect(game).not.toHaveProperty('answer');
    const word = (await prisma.orderGame.findUnique({
      where: { orderId: order.id },
    }))!.word;
    expect(GAME_WORDS.some((w) => w.word === word)).toBe(true);
    expect([...game.letters!].sort().join('')).toBe(
      word.split('').sort().join(''),
    );
    const wrong = (
      await customer
        .post(`/api/me/orders/${order.id}/game/guess`)
        .send({ guess: 'yanlış' })
        .expect(200)
    ).body as GameStateDto;
    expect(wrong.attemptsLeft).toBe(2);
    const won = (
      await customer
        .post(`/api/me/orders/${order.id}/game/guess`)
        .send({ guess: word.toLocaleLowerCase('tr-TR') })
        .expect(200)
    ).body as GameStateDto;
    expect(won.status).toBe('WON');
    let wallet = (await customer.get('/api/me/points').expect(200))
      .body as PointsDto;
    expect(wallet.balance).toBe(GAME_WIN_POINTS);
    expect(wallet.canSpend).toBe(false);

    // 100 puandan azken puanla ödenemez
    await customer
      .post('/api/orders')
      .send(
        orderBody({
          items: [{ menuItemId: item.id, quantity: qty }],
          usePoints: true,
        }),
      )
      .expect(400);

    await prisma.user.update({
      where: { id: customerId },
      data: { pointsBalance: 120 },
    });
    const paid = (
      await customer
        .post('/api/orders')
        .send(
          orderBody({
            items: [{ menuItemId: item.id, quantity: qty }],
            usePoints: true,
          }),
        )
        .expect(201)
    ).body as OrderDto;
    const payable = paid.subtotal + paid.deliveryFee - paid.campaignDiscount;
    expect(paid.pointsUsed).toBe(Math.min(120, Math.floor(payable / 100)));
    expect(paid.total).toBe(payable - paid.pointsDiscount);
    wallet = (await customer.get('/api/me/points').expect(200)).body;
    expect(wallet.balance).toBe(120 - paid.pointsUsed);
    await panel
      .patch(`/api/orders/${paid.id}/status`)
      .send({ status: 'REJECTED' })
      .expect(200);
    wallet = (await customer.get('/api/me/points').expect(200)).body;
    expect(wallet.balance).toBe(120);
    expect(wallet.entries.map((e) => e.reason)).toContain('ORDER_REFUND');

    // Değerlendirme ve restoran cevabı
    await customer
      .post(`/api/me/orders/${order.id}/review`)
      .send({ restaurantRating: 5, orderRating: 4, comment: 'Sıcak geldi' })
      .expect(200);
    const page = (
      await panel.get(`/api/restaurants/${restaurant.id}/panel/reviews`).expect(200)
    ).body as ReviewsPage;
    const mine = page.reviews.find((r) => r.orderId === order.id)!;
    expect(mine.customerName).toBe('Oyun T.');
    expect(mine.orderCode).toBe(order.code);
    await panel
      .post(`/api/reviews/${mine.id}/reply`)
      .send({ reply: 'Afiyet olsun!' })
      .expect(200);
    const pub = (
      await request(baseUrl).get(`/api/restaurants/${restaurant.id}/reviews`).expect(200)
    ).body as ReviewsPage;
    const shown = pub.reviews.find((r) => r.orderId === order.id)!;
    expect(shown.reply).toBe('Afiyet olsun!');
    expect(shown.orderCode).toBeUndefined();
    const detail = (
      await request(baseUrl).get(`/api/restaurants/${restaurant.id}`).expect(200)
    ).body as RestaurantDetail;
    expect(detail.rating?.count).toBeGreaterThan(0);
  });

  it('asistan anahtar yoksa kapalı görünür', async () => {
    const status = await panel
      .get(`/api/restaurants/${restaurant.id}/assistant`)
      .expect(200);
    expect(status.body.enabled).toBe(!!process.env.ANTHROPIC_API_KEY);
  });
});
