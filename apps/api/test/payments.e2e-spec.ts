/**
 * Online ödeme akışı (sahte sağlayıcıyla). Gerçek veritabanı ister; yoksa atlanır.
 */
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import {
  SocketEvents,
  type CustomerAuthResponse,
  type OrderDto,
  type RestaurantDetail,
  type RestaurantSummary,
} from '@uff/shared';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import {
  PAYMENT_PROVIDER,
  type CheckoutInput,
  type CheckoutResult,
  type PaymentProvider,
} from '../src/payments/payment-provider.js';
import { PaymentsService } from '../src/payments/payments.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

let dbReady = false;
try {
  const probe = new PrismaService();
  dbReady = (await probe.restaurant.count()) > 0;
  await probe.$disconnect();
} catch {
  dbReady = false;
}

class FakeProvider implements PaymentProvider {
  readonly name = 'IYZICO' as const;
  readonly configured = true;
  readonly sandbox = true;
  checkouts: CheckoutInput[] = [];
  results = new Map<string, CheckoutResult>();
  refunds: string[] = [];
  createCheckout(input: CheckoutInput) {
    this.checkouts.push(input);
    const token = `tok-${input.orderId}-${this.checkouts.length}`;
    return Promise.resolve({ token, paymentPageUrl: `https://pay.test/${token}` });
  }
  retrieveCheckout(token: string) {
    return Promise.resolve(
      this.results.get(token) ?? {
        status: 'PENDING' as const,
        paymentId: null,
        orderId: null,
        paidAmount: null,
        errorMessage: null,
      },
    );
  }
  refund(input: { paymentId: string }) {
    this.refunds.push(input.paymentId);
    return Promise.resolve();
  }
}

describe.skipIf(!dbReady)('Online ödeme (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let panelToken: string;
  let customerToken: string;
  let restaurant: RestaurantDetail;
  let panel: Socket;
  const provider = new FakeProvider();

  const lastToken = () =>
    `tok-${provider.checkouts.at(-1)!.orderId}-${provider.checkouts.length}`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PAYMENT_PROVIDER)
      .useValue(provider)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    await app.listen(0);
    baseUrl = await app.getUrl();

    const list = await request(baseUrl).get('/api/restaurants?city=isparta').expect(200);
    const open = (list.body as RestaurantSummary[]).find((r) => r.isOpen)!;
    restaurant = (await request(baseUrl).get(`/api/restaurants/${open.id}`).expect(200)).body;
    panelToken = (
      await request(baseUrl)
        .post('/api/auth/restaurant/login')
        .send({ login: `${open.slug}@ornek.uff`, password: 'ornek1234' })
        .expect(200)
    ).body.token;
    const phone = `0539${String(Date.now()).slice(-7)}`;
    customerToken = (
      (
        await request(baseUrl)
          .post('/api/auth/customer/signup')
          .send({ name: 'Kart Müşteri', phone, password: 'musteri-1234' })
          .expect(201)
      ).body as CustomerAuthResponse
    ).token;
    panel = io(`${baseUrl}/orders`, { transports: ['websocket'] });
    await panel.emitWithAck('join:restaurant', { token: panelToken });
  });

  afterAll(async () => {
    panel?.close();
    await app?.close();
  });

  async function placeOnline(): Promise<OrderDto> {
    const item = restaurant.categories.flatMap((c) => c.items).find((i) => i.available)!;
    const quantity = Math.max(1, Math.ceil(restaurant.minOrderAmount / item.price));
    return (
      await request(baseUrl)
        .post('/api/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          restaurantId: restaurant.id,
          items: [{ menuItemId: item.id, quantity }],
          paymentMethod: 'ONLINE_CARD',
          customerName: 'Kart Müşteri',
          customerPhone: '05320000009',
          deliveryAddress: 'Test Mh. Deneme Sk. No:1, Merkez',
          deliveryArea: restaurant.deliveryAreas?.[0],
        })
        .expect(201)
    ).body as OrderDto;
  }

  const activeIds = async () =>
    (
      (
        await request(baseUrl)
          .get(`/api/restaurants/${restaurant.id}/orders`)
          .set('Authorization', `Bearer ${panelToken}`)
          .expect(200)
      ).body as OrderDto[]
    ).map((o) => o.id);

  it('yapılandırmayı bildirir, misafir online ödeyemez', async () => {
    expect((await request(baseUrl).get('/api/payments/config').expect(200)).body).toEqual({
      onlineCard: true,
      sandbox: true,
    });
    await request(baseUrl)
      .post('/api/orders')
      .send({
        restaurantId: restaurant.id,
        items: [{ menuItemId: restaurant.categories[0]!.items[0]!.id, quantity: 5 }],
        paymentMethod: 'ONLINE_CARD',
        customerName: 'Misafir',
        customerPhone: '05320000010',
        deliveryAddress: 'Test Mh. Deneme Sk. No:1, Merkez',
        deliveryArea: restaurant.deliveryAreas?.[0],
      })
      .expect(400);
  });

  it('ödenince restorana düşer, ret edilince iade olur', async () => {
    const order = await placeOnline();
    expect(order.paymentStatus).toBe('AWAITING');
    expect(await activeIds()).not.toContain(order.id);

    const start = await request(baseUrl)
      .post(`/api/orders/${order.id}/payment`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(start.body.paymentPageUrl).toMatch(/^https:\/\/pay\.test\//);
    expect(provider.checkouts.at(-1)!.amount).toBe(order.total);
    expect(provider.checkouts.at(-1)!.callbackUrl).toMatch(/\/api\/payments\/iyzico\/callback$/);

    // Başarısız deneme: sipariş beklemede kalır
    provider.results.set(lastToken(), {
      status: 'FAILURE',
      paymentId: null,
      orderId: order.id,
      paidAmount: null,
      errorMessage: 'Kart limiti yetersiz',
    });
    const failPage = await request(baseUrl)
      .post('/api/payments/iyzico/callback')
      .type('form')
      .send({ token: lastToken() })
      .expect(200);
    expect(failPage.text).toContain('Ödeme tamamlanamadı');

    // Tekrar dene, bu kez öde
    await request(baseUrl)
      .post(`/api/orders/${order.id}/payment`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    provider.results.set(lastToken(), {
      status: 'SUCCESS',
      paymentId: 'pay-1',
      orderId: order.id,
      paidAmount: order.total,
      errorMessage: null,
    });
    const created = new Promise<OrderDto>((resolve) =>
      panel.once(SocketEvents.ORDER_CREATED, resolve),
    );
    const page = await request(baseUrl)
      .post('/api/payments/iyzico/callback')
      .type('form')
      .send({ token: lastToken() })
      .expect(200);
    expect(page.text).toContain('Ödeme alındı');
    expect(page.text).toContain('uff://odeme');
    expect((await created).id).toBe(order.id);
    expect(await activeIds()).toContain(order.id);

    const checked = await request(baseUrl)
      .post(`/api/orders/${order.id}/payment/check`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(checked.body.paymentStatus).toBe('PAID');

    // Ödenmiş siparişe yeni ödeme sayfası açılmaz
    await request(baseUrl)
      .post(`/api/orders/${order.id}/payment`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(400);

    const rejected = await request(baseUrl)
      .patch(`/api/orders/${order.id}/status`)
      .set('Authorization', `Bearer ${panelToken}`)
      .send({ status: 'REJECTED' })
      .expect(200);
    // Restoran reddetti: müşteriye iade tercihi sorulur
    expect(rejected.body.paymentStatus).toBe('REFUND_PENDING');
    expect(rejected.body.refundChoiceUntil).toBeTruthy();
    expect(provider.refunds).not.toContain('pay-1');
    const card = await request(baseUrl)
      .post(`/api/orders/${order.id}/refund-choice`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ refundTo: 'CARD' })
      .expect(200);
    expect(card.body.paymentStatus).toBe('REFUNDED');
    expect(provider.refunds).toContain('pay-1');
    // İkinci seçim yapılamaz
    await request(baseUrl)
      .post(`/api/orders/${order.id}/refund-choice`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ refundTo: 'WALLET' })
      .expect(400);
  });

  async function placePaid(paymentId: string) {
    const order = await placeOnline();
    await request(baseUrl)
      .post(`/api/orders/${order.id}/payment`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    provider.results.set(lastToken(), {
      status: 'SUCCESS',
      paymentId,
      orderId: order.id,
      paidAmount: order.total,
      errorMessage: null,
    });
    await request(baseUrl)
      .post('/api/payments/iyzico/callback')
      .type('form')
      .send({ token: lastToken() })
      .expect(200);
    return order;
  }

  it('iade ÜFF Cüzdan\'a alınabilir; tercih yapılmazsa süre sonunda karta iade edilir', async () => {
    const prisma = app.get(PrismaService);
    const balance = async () =>
      (await request(baseUrl).get('/api/me/wallet').set('Authorization', `Bearer ${customerToken}`).expect(200))
        .body.balance as number;

    // Müşteri ilk 3 dakikada iptal edip cüzdanı seçer
    const a = await placePaid('pay-wallet');
    const before = await balance();
    const cancelled = await request(baseUrl)
      .post(`/api/orders/${a.id}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ refundTo: 'WALLET' })
      .expect(200);
    expect(cancelled.body).toMatchObject({ status: 'CANCELLED', paymentStatus: 'WALLET_REFUNDED' });
    expect(provider.refunds).not.toContain('pay-wallet');
    expect(await balance()).toBe(before + Math.ceil(a.total / 100));

    // Restoran reddetti, müşteri seçmedi: süre dolunca karta iade
    const b = await placePaid('pay-late');
    await request(baseUrl)
      .patch(`/api/orders/${b.id}/status`)
      .set('Authorization', `Bearer ${panelToken}`)
      .send({ status: 'REJECTED' })
      .expect(200);
    await prisma.order.update({
      where: { id: b.id },
      data: { refundChoiceUntil: new Date(Date.now() - 1000) },
    });
    await app.get(PaymentsService).tick();
    const o = (await request(baseUrl).get(`/api/orders/${b.id}`).expect(200)).body as OrderDto;
    expect(o.paymentStatus).toBe('REFUNDED');
    expect(provider.refunds).toContain('pay-late');
  });

  it('tutar tutmazsa sipariş iptal edilip iade edilir', async () => {
    const order = await placeOnline();
    await request(baseUrl)
      .post(`/api/orders/${order.id}/payment`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    provider.results.set(lastToken(), {
      status: 'SUCCESS',
      paymentId: 'pay-wrong',
      orderId: order.id,
      paidAmount: 1,
      errorMessage: null,
    });
    await request(baseUrl)
      .post('/api/payments/iyzico/callback')
      .type('form')
      .send({ token: lastToken() })
      .expect(200);
    const o = (await request(baseUrl).get(`/api/orders/${order.id}`).expect(200)).body as OrderDto;
    expect(o.status).toBe('CANCELLED');
    expect(o.paymentStatus).toBe('REFUNDED');
    expect(await activeIds()).not.toContain(order.id);
  });

  it('müşteri ödemeden vazgeçerse ya da süre dolarsa ödenmedi kapanır', async () => {
    const a = await placeOnline();
    const cancelled = await request(baseUrl)
      .post(`/api/orders/${a.id}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(cancelled.body).toMatchObject({ status: 'CANCELLED', paymentStatus: 'UNPAID' });

    const b = await placeOnline();
    const prisma = app.get(PrismaService);
    await prisma.order.update({
      where: { id: b.id },
      data: { createdAt: new Date(Date.now() - 60 * 60 * 1000) },
    });
    await app.get(PaymentsService).tick();
    const o = (await request(baseUrl).get(`/api/orders/${b.id}`).expect(200)).body as OrderDto;
    expect(o).toMatchObject({ status: 'CANCELLED', paymentStatus: 'UNPAID' });

    // Restoran ödenmemiş siparişe dokunamaz
    await request(baseUrl)
      .patch(`/api/orders/${b.id}/status`)
      .set('Authorization', `Bearer ${panelToken}`)
      .send({ status: 'ACCEPTED' })
      .expect(404);
  });
});
