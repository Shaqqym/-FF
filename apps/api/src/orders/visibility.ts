import type { Prisma } from '../generated/prisma/client.js';

/**
 * Restoranın ve raporların gördüğü siparişler: online ödemesi beklenen
 * (AWAITING) ya da hiç ödenmeden kapanan (UNPAID) siparişler gerçek sipariş
 * sayılmaz; restoran paneline, kazanca ve yönetim istatistiklerine girmez.
 */
export const VISIBLE_ORDER = {
  paymentStatus: { notIn: ['AWAITING', 'UNPAID'] },
} satisfies Prisma.OrderWhereInput;
