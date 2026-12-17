import { type OrderDto } from '@uff/shared';
import { Prisma } from '../generated/prisma/client.js';

export const orderInclude = {
  restaurant: {
    select: {
      id: true,
      name: true,
      address: true,
      phone: true,
      // Restoran telefonu girilmemişse müşteri yetkilinin cep telefonunu arar
      owner: { select: { phone: true } },
      staff: {
        where: { role: 'RESTAURANT_OWNER' },
        select: { phone: true },
        take: 1,
      },
    },
  },
  items: {
    select: {
      id: true,
      menuItemId: true,
      surprisePackageId: true,
      name: true,
      quantity: true,
      unitPrice: true,
    },
  },
  review: { select: { id: true } },
} as const;

export type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;
export type Tx = Prisma.TransactionClient;

export function toDto(order: OrderRow): OrderDto {
  const {
    customerId: _c,
    restaurantId: _r,
    campaignId: _cid,
    paymentProvider: _pp,
    paymentToken: _pt,
    paymentId: _pid,
    paymentError: _pe,
    commissionBps: _cb,
    review,
    restaurant: { owner, staff, ...restaurant },
    ...rest
  } = order;
  return {
    ...rest,
    restaurant: {
      ...restaurant,
      phone: restaurant.phone ?? owner?.phone ?? staff[0]?.phone ?? null,
    },
    reviewed: !!review,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    deliveredAt: order.deliveredAt?.toISOString() ?? null,
    paidAt: order.paidAt?.toISOString() ?? null,
    refundedAt: order.refundedAt?.toISOString() ?? null,
    refundChoiceUntil: order.refundChoiceUntil?.toISOString() ?? null,
    preparingAt: order.preparingAt?.toISOString() ?? null,
    onTheWayAt: order.onTheWayAt?.toISOString() ?? null,
  };
}

/**
 * İptal/ret: kullanılan puanları iade eder, sürpriz paket adetlerini geri koyar.
 * Siparişin durumu değiştirildikten sonra aynı işlem içinde çağrılır.
 */
export async function releaseOrder(tx: Tx, orderId: string) {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    select: {
      customerId: true,
      pointsUsed: true,
      items: { select: { surprisePackageId: true, quantity: true } },
    },
  });
  if (!order) return;
  if (order.pointsUsed > 0) {
    await tx.user.update({
      where: { id: order.customerId },
      data: { pointsBalance: { increment: order.pointsUsed } },
    });
    await tx.pointTransaction.create({
      data: {
        userId: order.customerId,
        amount: order.pointsUsed,
        reason: 'ORDER_REFUND',
        orderId,
      },
    });
  }
  for (const item of order.items) {
    if (!item.surprisePackageId) continue;
    await tx.surprisePackage.update({
      where: { id: item.surprisePackageId },
      data: { remaining: { increment: item.quantity } },
    });
  }
}
