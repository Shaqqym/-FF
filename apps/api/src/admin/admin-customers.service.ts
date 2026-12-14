import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  AdminCustomerDetail,
  AdminCustomerList,
  AdminCustomerRow,
  AdminCustomerSort,
} from '@uff/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { VISIBLE_ORDER } from '../orders/visibility.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const CUSTOMER_PAGE_SIZE = 50;

/** Arama: ad / e-posta içinde geçen ya da telefonda geçen rakamlar */
export function customerSearch(q: string): Prisma.UserWhereInput | null {
  const text = q.trim();
  if (!text) return null;
  let digits = text.replace(/\D/g, '');
  if (digits.startsWith('90') && digits.length > 10) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  const or: Prisma.UserWhereInput[] = [
    { name: { contains: text, mode: 'insensitive' } },
    { email: { contains: text, mode: 'insensitive' } },
  ];
  if (digits.length >= 3) or.push({ phone: { contains: digits } });
  return { OR: or };
}

interface Agg {
  orderCount: number;
  deliveredCount: number;
  cancelledCount: number;
  totalSpent: number;
  lastOrderAt: Date | null;
}

const emptyAgg = (): Agg => ({
  orderCount: 0,
  deliveredCount: 0,
  cancelledCount: 0,
  totalSpent: 0,
  lastOrderAt: null,
});

/** Siparişi olan ya da müşteri olarak kayıtlı kullanıcılar */
const customerScope: Prisma.UserWhereInput = {
  OR: [{ role: 'CUSTOMER' }, { orders: { some: {} } }],
};

const userSelect = {
  id: true,
  name: true,
  phone: true,
  email: true,
  passwordHash: true,
  createdAt: true,
  kvkkAcceptedAt: true,
  pointsBalance: true,
} as const;

type UserRow = Prisma.UserGetPayload<{ select: typeof userSelect }>;

/** Yönetim paneli: müşteri listesi ve müşteri ayrıntısı. */
@Injectable()
export class AdminCustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    q: string,
    sort: AdminCustomerSort,
    page: number,
  ): Promise<AdminCustomerList> {
    const search = customerSearch(q);
    const where: Prisma.UserWhereInput = search
      ? { AND: [customerScope, search] }
      : customerScope;
    const [users, groups, totalCount, registeredCount, orderingCount] =
      await Promise.all([
        this.prisma.user.findMany({ where, select: userSelect }),
        this.prisma.order.groupBy({
          by: ['customerId', 'status'],
          where: search
            ? { customer: search, ...VISIBLE_ORDER }
            : { ...VISIBLE_ORDER },
          _count: { _all: true },
          _sum: { total: true, pointsDiscount: true },
          _max: { createdAt: true },
        }),
        this.prisma.user.count({ where: customerScope }),
        this.prisma.user.count({
          where: { AND: [customerScope, { passwordHash: { not: null } }] },
        }),
        this.prisma.user.count({ where: { orders: { some: {} } } }),
      ]);

    const aggs = new Map<string, Agg>();
    for (const g of groups) {
      const a = aggs.get(g.customerId) ?? emptyAgg();
      a.orderCount += g._count._all;
      if (g.status === 'DELIVERED') {
        a.deliveredCount += g._count._all;
        a.totalSpent += (g._sum.total ?? 0) + (g._sum.pointsDiscount ?? 0);
      }
      if (g.status === 'CANCELLED' || g.status === 'REJECTED')
        a.cancelledCount += g._count._all;
      const last = g._max.createdAt;
      if (last && (!a.lastOrderAt || last > a.lastOrderAt))
        a.lastOrderAt = last;
      aggs.set(g.customerId, a);
    }
    const agg = (id: string) => aggs.get(id) ?? emptyAgg();

    const key: Record<AdminCustomerSort, (u: UserRow) => number> = {
      recent: (u) => agg(u.id).lastOrderAt?.getTime() ?? 0,
      spent: (u) => agg(u.id).totalSpent,
      orders: (u) => agg(u.id).orderCount,
      newest: (u) => u.createdAt.getTime(),
    };
    const f = key[sort];
    users.sort(
      (a, b) => f(b) - f(a) || b.createdAt.getTime() - a.createdAt.getTime(),
    );

    const pageCount = Math.max(1, Math.ceil(users.length / CUSTOMER_PAGE_SIZE));
    const current = Math.min(Math.max(1, page), pageCount);
    const slice = users.slice(
      (current - 1) * CUSTOMER_PAGE_SIZE,
      current * CUSTOMER_PAGE_SIZE,
    );
    const rows = await this.rows(slice, agg);
    return {
      total: users.length,
      page: current,
      pageSize: CUSTOMER_PAGE_SIZE,
      totals: { customerCount: totalCount, registeredCount, orderingCount },
      customers: rows,
    };
  }

  async detail(id: string): Promise<AdminCustomerDetail> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: userSelect,
    });
    if (!user) throw new NotFoundException('Müşteri bulunamadı');

    const [orders, reviews, blocks] = await Promise.all([
      this.prisma.order.findMany({
        where: { customerId: id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          code: true,
          status: true,
          paymentMethod: true,
          paymentStatus: true,
          total: true,
          pointsDiscount: true,
          customerName: true,
          deliveryArea: true,
          deliveryAddress: true,
          createdAt: true,
          deliveredAt: true,
          restaurantId: true,
          restaurant: { select: { name: true } },
          items: { select: { name: true, quantity: true } },
        },
      }),
      this.prisma.review.findMany({
        where: { customerId: id },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          restaurantRating: true,
          orderRating: true,
          comment: true,
          createdAt: true,
          restaurant: { select: { name: true } },
        },
      }),
      this.prisma.customerBlock.findMany({
        where: { customerId: id },
        orderBy: { createdAt: 'desc' },
        select: {
          reason: true,
          createdAt: true,
          restaurant: { select: { name: true } },
        },
      }),
    ]);

    const a = emptyAgg();
    const addresses = new Map<
      string,
      {
        address: string;
        area: string | null;
        orderCount: number;
        lastUsedAt: Date;
      }
    >();
    const favorites = new Map<
      string,
      { restaurantId: string; name: string; orderCount: number }
    >();
    for (const o of orders) {
      // Ödenmemiş online siparişler listede görünür ama sayılmaz
      if (o.paymentStatus === 'AWAITING' || o.paymentStatus === 'UNPAID') continue;
      a.orderCount++;
      if (o.status === 'DELIVERED') {
        a.deliveredCount++;
        a.totalSpent += o.total + o.pointsDiscount;
      }
      if (o.status === 'CANCELLED' || o.status === 'REJECTED')
        a.cancelledCount++;
      if (!a.lastOrderAt) a.lastOrderAt = o.createdAt;

      const addrKey = `${o.deliveryAddress.trim().toLocaleLowerCase('tr')}|${o.deliveryArea ?? ''}`;
      const addr = addresses.get(addrKey);
      if (addr) addr.orderCount++;
      else
        addresses.set(addrKey, {
          address: o.deliveryAddress,
          area: o.deliveryArea,
          orderCount: 1,
          lastUsedAt: o.createdAt,
        });

      const fav = favorites.get(o.restaurantId);
      if (fav) fav.orderCount++;
      else
        favorites.set(o.restaurantId, {
          restaurantId: o.restaurantId,
          name: o.restaurant.name,
          orderCount: 1,
        });
    }
    const [customer] = await this.rows([user], () => a);

    return {
      customer: customer!,
      addresses: [...addresses.values()].map((x) => ({
        ...x,
        lastUsedAt: x.lastUsedAt.toISOString(),
      })),
      orders: orders.slice(0, 100).map((o) => ({
        id: o.id,
        code: o.code,
        status: o.status,
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        total: o.total + o.pointsDiscount,
        customerName: o.customerName,
        deliveryArea: o.deliveryArea,
        deliveryAddress: o.deliveryAddress,
        createdAt: o.createdAt.toISOString(),
        deliveredAt: o.deliveredAt?.toISOString() ?? null,
        restaurantId: o.restaurantId,
        restaurantName: o.restaurant.name,
        itemSummary: o.items.map((i) => `${i.quantity}× ${i.name}`).join(', '),
      })),
      reviews: reviews.map((r) => ({
        id: r.id,
        restaurantName: r.restaurant.name,
        restaurantRating: r.restaurantRating,
        orderRating: r.orderRating,
        comment: r.comment,
        createdAt: r.createdAt.toISOString(),
      })),
      blocks: blocks.map((b) => ({
        restaurantName: b.restaurant.name,
        reason: b.reason,
        createdAt: b.createdAt.toISOString(),
      })),
      favoriteRestaurants: [...favorites.values()]
        .sort((x, y) => y.orderCount - x.orderCount)
        .slice(0, 5),
    };
  }

  /** Sayfadaki müşteriler için son adres ve engel sayısını ekler. */
  private async rows(
    users: UserRow[],
    agg: (id: string) => Agg,
  ): Promise<AdminCustomerRow[]> {
    const ids = users.map((u) => u.id);
    if (!ids.length) return [];
    const [lastOrders, blocks] = await Promise.all([
      this.prisma.order.findMany({
        where: { customerId: { in: ids } },
        orderBy: { createdAt: 'desc' },
        distinct: ['customerId'],
        select: { customerId: true, deliveryAddress: true, deliveryArea: true },
      }),
      this.prisma.customerBlock.groupBy({
        by: ['customerId'],
        where: { customerId: { in: ids } },
        _count: { _all: true },
      }),
    ]);
    return users.map((u) => {
      const a = agg(u.id);
      const last = lastOrders.find((o) => o.customerId === u.id);
      return {
        id: u.id,
        name: u.name,
        phone: u.phone,
        email: u.email,
        registered: !!u.passwordHash,
        createdAt: u.createdAt.toISOString(),
        kvkkAcceptedAt: u.kvkkAcceptedAt?.toISOString() ?? null,
        pointsBalance: u.pointsBalance,
        orderCount: a.orderCount,
        deliveredCount: a.deliveredCount,
        cancelledCount: a.cancelledCount,
        totalSpent: a.totalSpent,
        lastOrderAt: a.lastOrderAt?.toISOString() ?? null,
        lastAddress: last?.deliveryAddress ?? null,
        lastArea: last?.deliveryArea ?? null,
        blockedByCount:
          blocks.find((b) => b.customerId === u.id)?._count._all ?? 0,
      };
    });
  }
}
