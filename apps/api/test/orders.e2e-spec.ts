/**
 * Uçtan uca sipariş akışı. Gerçek veritabanı ister:
 *   pnpm db:up && pnpm --filter @uff/api db:deploy && pnpm --filter @uff/api db:seed
 * Veritabanına ulaşılamazsa testler atlanır.
 */
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import {
  SocketEvents,
  type OrderDto,
  type RestaurantDetail,
  type RestaurantSummary,
} from '@uff/shared';
import { io, type Socket } from 'socket.io-client';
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

describe.skipIf(!dbReady)('Sipariş akışı (e2e)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let panel: Socket;
  let token: string;
  let restaurant: RestaurantDetail;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['health'] });
    await app.listen(0);
    baseUrl = await app.getUrl();

    const list = await request(baseUrl)
      .get('/api/restaurants?city=isparta')
      .expect(200);
    const open = (list.body as RestaurantSummary[]).find((r) => r.isOpen);
    if (!open) throw new Error('Açık restoran yok; seed çalıştırıldı mı?');
    restaurant = (
      await request(baseUrl).get(`/api/restaurants/${open.id}`).expect(200)
    ).body;

    const login = await request(baseUrl)
      .post('/api/auth/restaurant/login')
      .send({ login: `${open.slug}@ornek.uff`, password: 'ornek1234' })
      .expect(200);
    token = login.body.token as string;

    panel = io(`${baseUrl}/orders`, { transports: ['websocket'] });
    expect(await panel.emitWithAck('join:restaurant', { token })).toEqual({
      joined: restaurant.id,
    });
  });

  afterAll(async () => {
    panel?.close();
    await app?.close();
  });

  function cartReachingMinimum() {
    const item = restaurant.categories
      .flatMap((c) => c.items)
      .find((i) => i.available)!;
    const quantity = Math.max(
      1,
      Math.ceil(restaurant.minOrderAmount / item.price),
    );
    return { item, quantity };
  }

  it('sipariş verilir, panele canlı düşer, durum ilerletilir', async () => {
    const { item, quantity } = cartReachingMinimum();
    const created = new Promise<OrderDto>((resolve) =>
      panel.once(SocketEvents.ORDER_CREATED, resolve),
    );

    const res = await request(baseUrl)
      .post('/api/orders')
      .send({
        restaurantId: restaurant.id,
        items: [{ menuItemId: item.id, quantity }],
        paymentMethod: 'CASH_ON_DELIVERY',
        customerName: 'Test Müşteri',
        customerPhone: '0532 000 00 01',
        deliveryAddress: 'Test Mh. Deneme Sk. No:1, Merkez',
        price: 1, // istemci fiyatı yok sayılmalı
      })
      .expect(201);
    const order = res.body as OrderDto;

    expect(order.status).toBe('PENDING');
    expect(order.subtotal).toBe(item.price * quantity);
    expect(order.total).toBe(order.subtotal + restaurant.deliveryFee);
    expect(order.customerPhone).toBe('05320000001');
    expect((await created).id).toBe(order.id);

    const customer = io(`${baseUrl}/orders`, { transports: ['websocket'] });
    await customer.emitWithAck('join:order', order.id);
    const changed = new Promise((resolve) =>
      customer.once(SocketEvents.ORDER_STATUS_CHANGED, resolve),
    );

    await request(baseUrl)
      .patch(`/api/orders/${order.id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'ACCEPTED' })
      .expect(200);
    expect(await changed).toEqual({ orderId: order.id, status: 'ACCEPTED' });
    customer.close();

    // Atlama yapılamaz
    const skip = await request(baseUrl)
      .patch(`/api/orders/${order.id}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'DELIVERED' })
      .expect(400);
    expect(skip.body.message).toMatch(/yapılamaz/);

    for (const status of ['PREPARING', 'ON_THE_WAY', 'DELIVERED']) {
      await request(baseUrl)
        .patch(`/api/orders/${order.id}/status`)
        .set('Authorization', `Bearer ${token}`)
        .send({ status })
        .expect(200);
    }

    const active = await request(baseUrl)
      .get(`/api/restaurants/${restaurant.id}/orders`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect((active.body as OrderDto[]).some((o) => o.id === order.id)).toBe(
      false,
    );
    const recent = await request(baseUrl)
      .get(`/api/restaurants/${restaurant.id}/orders?scope=recent`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(
      (recent.body as OrderDto[]).some(
        (o) => o.id === order.id && o.status === 'DELIVERED',
      ),
    ).toBe(true);
  });

  it('kapalı restorana sipariş verilemez', async () => {
    await request(baseUrl)
      .patch(`/api/restaurants/${restaurant.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ isOpen: false })
      .expect(200);
    try {
      const { item, quantity } = cartReachingMinimum();
      const res = await request(baseUrl)
        .post('/api/orders')
        .send({
          restaurantId: restaurant.id,
          items: [{ menuItemId: item.id, quantity }],
          paymentMethod: 'CASH_ON_DELIVERY',
          customerName: 'Test Müşteri',
          customerPhone: '05320000001',
          deliveryAddress: 'Test Mh. Deneme Sk. No:1, Merkez',
        })
        .expect(400);
      expect(res.body.message).toBe('Restoran şu an sipariş almıyor');
    } finally {
      await request(baseUrl)
        .patch(`/api/restaurants/${restaurant.id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ isOpen: true })
        .expect(200);
    }
  });
});
