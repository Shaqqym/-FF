import { Injectable, NotFoundException } from '@nestjs/common';
import {
  ACTIVE_ORDER_STATUSES,
  addDays,
  isWithinHours,
  periodRange,
  todayHoursText,
  type AdminOverview,
  type AdminRestaurantDetail,
  type AdminRestaurantRow,
  type OpeningHours,
  type ReportPeriod,
} from '@uff/shared';
import { commissionPercent } from '../auth/restaurant-terms.js';
import { OrdersService } from '../orders/orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  buildStats,
  restaurantPercent,
  type AdminCounts,
  type AdminDeliveredRow,
} from './stats.js';

const restaurantSelect = {
  id: true,
  name: true,
  slug: true,
  address: true,
  phone: true,
  createdAt: true,
  isOpen: true,
  autoOpenClose: true,
  openingHours: true,
  busyExtraMinutes: true,
  commissionBps: true,
  city: { select: { name: true } },
  staff: {
    where: { role: 'RESTAURANT_OWNER' },
    select: { name: true, phone: true, email: true },
    take: 1,
  },
  _count: { select: { menuItems: { where: { archivedAt: null } } } },
} as const;

const deliveredSelect = {
  restaurantId: true,
  total: true,
  pointsDiscount: true,
  subtotal: true,
  deliveryFee: true,
  paymentMethod: true,
  createdAt: true,
  deliveredAt: true,
  preparingAt: true,
  onTheWayAt: true,
} as const;

const hoursOf = (v: unknown): OpeningHours | null =>
  Array.isArray(v) && v.length === 7 ? (v as OpeningHours) : null;

/** Yönetim paneli: tüm restoranların sipariş, kazanç ve performansı. */
@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
  ) {}

  async overview(period: ReportPeriod, date: string): Promise<AdminOverview> {
    return this.build(period, date);
  }

  async restaurant(
    id: string,
    period: ReportPeriod,
    date: string,
  ): Promise<AdminRestaurantDetail> {
    const exists = await this.prisma.restaurant.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('Restoran bulunamadı');
    const [overview, earnings, recent, reviews] = await Promise.all([
      this.build(period, date, id),
      this.orders.earnings(id, period, date),
      this.prisma.order.findMany({
        where: { restaurantId: id },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          code: true,
          status: true,
          paymentMethod: true,
          total: true,
          pointsDiscount: true,
          customerName: true,
          deliveryArea: true,
          createdAt: true,
          deliveredAt: true,
        },
      }),
      this.prisma.review.findMany({
        where: { restaurantId: id },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          restaurantRating: true,
          orderRating: true,
          comment: true,
          createdAt: true,
        },
      }),
    ]);
    return {
      restaurant: overview.restaurants[0]!,
      earnings,
      recentOrders: recent.map(({ pointsDiscount, ...o }) => ({
        ...o,
        total: o.total + pointsDiscount,
        createdAt: o.createdAt.toISOString(),
        deliveredAt: o.deliveredAt?.toISOString() ?? null,
      })),
      reviews: reviews.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  private async build(
    period: ReportPeriod,
    date: string,
    onlyId?: string,
  ): Promise<AdminOverview> {
    const range = periodRange(period, date);
    const scope = onlyId ? { restaurantId: onlyId } : {};
    const now = new Date();
    const [
      restaurants,
      delivered,
      created,
      closed,
      active,
      lastOrders,
      ratings,
    ] = await Promise.all([
      this.prisma.restaurant.findMany({
        where: onlyId ? { id: onlyId } : {},
        select: restaurantSelect,
        orderBy: { name: 'asc' },
      }),
      this.prisma.order.findMany({
        where: {
          ...scope,
          status: 'DELIVERED',
          deliveredAt: { gte: range.start, lt: range.end },
        },
        select: deliveredSelect,
      }),
      this.prisma.order.groupBy({
        by: ['restaurantId'],
        where: { ...scope, createdAt: { gte: range.start, lt: range.end } },
        _count: { _all: true },
      }),
      this.prisma.order.groupBy({
        by: ['restaurantId', 'status'],
        where: {
          ...scope,
          status: { in: ['CANCELLED', 'REJECTED'] },
          updatedAt: { gte: range.start, lt: range.end },
        },
        _count: { _all: true },
      }),
      this.prisma.order.groupBy({
        by: ['restaurantId'],
        where: { ...scope, status: { in: [...ACTIVE_ORDER_STATUSES] } },
        _count: { _all: true },
      }),
      this.prisma.order.groupBy({
        by: ['restaurantId'],
        where: scope,
        _max: { createdAt: true },
      }),
      this.prisma.review.groupBy({
        by: ['restaurantId'],
        where: scope,
        _avg: { restaurantRating: true },
        _count: { _all: true },
      }),
    ]);

    const defaultPercent = commissionPercent();
    const percent = new Map(
      restaurants.map((r) => [
        r.id,
        restaurantPercent(r.commissionBps, defaultPercent),
      ]),
    );
    const percentOf = (id: string) => percent.get(id) ?? defaultPercent;

    const deliveredBy = new Map<string, AdminDeliveredRow[]>();
    for (const o of delivered) {
      const list = deliveredBy.get(o.restaurantId) ?? [];
      list.push(o);
      deliveredBy.set(o.restaurantId, list);
    }
    const countsOf = (id: string): AdminCounts => ({
      orderCount: created.find((c) => c.restaurantId === id)?._count._all ?? 0,
      cancelledCount:
        closed.find((c) => c.restaurantId === id && c.status === 'CANCELLED')
          ?._count._all ?? 0,
      rejectedCount:
        closed.find((c) => c.restaurantId === id && c.status === 'REJECTED')
          ?._count._all ?? 0,
    });

    const rows: AdminRestaurantRow[] = restaurants.map((r) => {
      const hours = hoursOf(r.openingHours);
      const owner = r.staff[0];
      const rating = ratings.find((x) => x.restaurantId === r.id);
      const last = lastOrders.find((x) => x.restaurantId === r.id)?._max
        .createdAt;
      return {
        id: r.id,
        name: r.name,
        slug: r.slug,
        city: r.city.name,
        address: r.address,
        phone: r.phone,
        ownerName: owner?.name ?? null,
        ownerPhone: owner?.phone ?? null,
        ownerEmail: owner?.email ?? null,
        createdAt: r.createdAt.toISOString(),
        isOpen: r.isOpen,
        autoOpenClose: r.autoOpenClose,
        openingHours: hours,
        withinHoursNow: hours ? isWithinHours(hours, now) : null,
        todayHours: hours ? todayHoursText(hours, now) : null,
        busyExtraMinutes: r.busyExtraMinutes,
        menuItemCount: r._count.menuItems,
        activeOrderCount:
          active.find((a) => a.restaurantId === r.id)?._count._all ?? 0,
        lastOrderAt: last?.toISOString() ?? null,
        rating: {
          average:
            rating?._avg.restaurantRating != null
              ? Math.round(rating._avg.restaurantRating * 10) / 10
              : null,
          count: rating?._count._all ?? 0,
        },
        stats: buildStats(
          deliveredBy.get(r.id) ?? [],
          countsOf(r.id),
          percentOf,
          percentOf(r.id),
        ),
      };
    });

    const sum = (f: (c: AdminCounts) => number) =>
      rows.reduce((s, r) => s + f(r.stats), 0);
    const totals = buildStats(
      delivered,
      {
        orderCount: sum((c) => c.orderCount),
        cancelledCount: sum((c) => c.cancelledCount),
        rejectedCount: sum((c) => c.rejectedCount),
      },
      percentOf,
      defaultPercent,
    );

    return {
      period,
      startDate: range.startKey,
      endDate: addDays(range.endKey, -1),
      generatedAt: now.toISOString(),
      totals: {
        ...totals,
        restaurantCount: rows.length,
        openCount: rows.filter((r) => r.isOpen).length,
        activeOrderCount: rows.reduce((s, r) => s + r.activeOrderCount, 0),
        restaurantsWithOrders: rows.filter((r) => r.stats.orderCount > 0)
          .length,
      },
      restaurants: rows,
    };
  }
}
