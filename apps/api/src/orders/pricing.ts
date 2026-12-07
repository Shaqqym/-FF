import type { CreateOrderItem, Kurus } from '@uff/shared';

export interface PricedMenuItem {
  id: string;
  name: string;
  price: Kurus;
  available: boolean;
}

export interface PricedLine {
  menuItemId: string;
  name: string;
  quantity: number;
  unitPrice: Kurus;
}

export class PricingError extends Error {}

/**
 * Sepeti sunucudaki güncel fiyatlarla hesaplar. Uygulamanın gönderdiği
 * fiyata asla güvenilmez. Aynı ürün birden çok satırda gelirse birleştirilir.
 */
export function priceOrder(
  requested: CreateOrderItem[],
  menu: PricedMenuItem[],
  deliveryFee: Kurus,
  minOrderAmount: Kurus,
): { lines: PricedLine[]; subtotal: Kurus; deliveryFee: Kurus; total: Kurus } {
  const byId = new Map(menu.map((m) => [m.id, m]));
  const quantities = new Map<string, number>();
  for (const item of requested) {
    quantities.set(
      item.menuItemId,
      (quantities.get(item.menuItemId) ?? 0) + item.quantity,
    );
  }

  const lines: PricedLine[] = [];
  for (const [menuItemId, quantity] of quantities) {
    const menuItem = byId.get(menuItemId);
    if (!menuItem)
      throw new PricingError('Sepetteki bir ürün bu restoranın menüsünde yok');
    if (!menuItem.available)
      throw new PricingError(`"${menuItem.name}" şu an satışta değil`);
    lines.push({
      menuItemId,
      name: menuItem.name,
      quantity,
      unitPrice: menuItem.price,
    });
  }

  const subtotal = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  if (subtotal < minOrderAmount) {
    throw new PricingError(
      'Sepet tutarı restoranın minimum sipariş tutarının altında',
    );
  }
  return { lines, subtotal, deliveryFee, total: subtotal + deliveryFee };
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Telefonda okunması kolay 6 haneli sipariş kodu (0/O, 1/I karışmaz). */
export function generateOrderCode(random: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 6; i++)
    code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  return code;
}
