import { generateOrderCode, priceOrder, PricingError } from './pricing.js';

const menu = [
  { id: 'kebap', name: 'Adana Kebap', price: 39000, available: true },
  { id: 'ayran', name: 'Ayran', price: 4500, available: true },
  { id: 'tatli', name: 'Künefe', price: 15000, available: false },
];

describe('priceOrder', () => {
  it('sunucu fiyatlarıyla ara toplam, teslimat ve toplamı hesaplar', () => {
    const result = priceOrder(
      [
        { menuItemId: 'kebap', quantity: 2 },
        { menuItemId: 'ayran', quantity: 1 },
        { menuItemId: 'ayran', quantity: 1 },
      ],
      menu,
      3500,
      25000,
    );
    expect(result.subtotal).toBe(2 * 39000 + 2 * 4500);
    expect(result.total).toBe(result.subtotal + 3500);
    expect(result.lines).toEqual([
      {
        menuItemId: 'kebap',
        name: 'Adana Kebap',
        quantity: 2,
        unitPrice: 39000,
      },
      { menuItemId: 'ayran', name: 'Ayran', quantity: 2, unitPrice: 4500 },
    ]);
  });

  it('menüde olmayan ürünü reddeder', () => {
    expect(() =>
      priceOrder([{ menuItemId: 'yok', quantity: 1 }], menu, 0, 0),
    ).toThrow(PricingError);
  });

  it('satışta olmayan ürünü reddeder', () => {
    expect(() =>
      priceOrder([{ menuItemId: 'tatli', quantity: 1 }], menu, 0, 0),
    ).toThrow(/satışta değil/);
  });

  it('minimum sipariş tutarının altını reddeder', () => {
    expect(() =>
      priceOrder([{ menuItemId: 'ayran', quantity: 1 }], menu, 0, 25000),
    ).toThrow(/minimum/);
  });
});

describe('generateOrderCode', () => {
  it('karışan karakterler olmadan 6 haneli kod üretir', () => {
    for (let i = 0; i < 200; i++)
      expect(generateOrderCode()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });
});
