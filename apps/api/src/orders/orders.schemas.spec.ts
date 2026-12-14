import { canRestaurantTransition, normalizeTrPhone } from '@uff/shared';
import { createOrderSchema } from './orders.schemas.js';

const valid = {
  restaurantId: 'r1',
  items: [{ menuItemId: 'm1', quantity: 1 }],
  paymentMethod: 'CASH_ON_DELIVERY',
  customerName: 'Ayşe Yılmaz',
  customerPhone: '+90 532 123 45 67',
  deliveryAddress: 'Çünür Mh. 3201. Sk. No:5 D:3, Merkez',
};

describe('createOrderSchema', () => {
  it('telefonu 05XXXXXXXXX biçimine çevirir', () => {
    expect(createOrderSchema.parse(valid).customerPhone).toBe('05321234567');
  });

  it('online kartı kabul eder (sağlayıcı ayarı serviste kontrol edilir)', () => {
    const r = createOrderSchema.safeParse({
      ...valid,
      paymentMethod: 'ONLINE_CARD',
    });
    expect(r.success).toBe(true);
  });

  it('bilinmeyen ödeme yöntemini reddeder', () => {
    const r = createOrderSchema.safeParse({ ...valid, paymentMethod: 'BITCOIN' });
    expect(r.success).toBe(false);
  });

  it('boş sepeti reddeder', () => {
    const r = createOrderSchema.safeParse({ ...valid, items: [] });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('Sepet boş');
  });
});

describe('normalizeTrPhone', () => {
  it.each([
    ['05321234567', '05321234567'],
    ['5321234567', '05321234567'],
    ['0532 123 45 67', '05321234567'],
    ['902121234567', null],
    ['123', null],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeTrPhone(input)).toBe(expected);
  });
});

describe('canRestaurantTransition', () => {
  it('sıralı akışa izin verir, geri dönüşe ve kapalı siparişe izin vermez', () => {
    expect(canRestaurantTransition('PENDING', 'ACCEPTED')).toBe(true);
    expect(canRestaurantTransition('ON_THE_WAY', 'DELIVERED')).toBe(true);
    expect(canRestaurantTransition('PENDING', 'DELIVERED')).toBe(false);
    expect(canRestaurantTransition('PREPARING', 'ACCEPTED')).toBe(false);
    expect(canRestaurantTransition('DELIVERED', 'CANCELLED')).toBe(false);
  });
});
