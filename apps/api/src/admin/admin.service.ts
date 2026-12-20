import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ACTIVE_ORDER_STATUSES,
  addDays,
  isWithinHours,
  periodRange,
  todayHoursText,
  type AdminOverview,
  type AdminPaymentsSummary,
  type AdminRestaurantDetail,
  type AdminRestaurantRow,
  type OpeningHours,
  type ReportPeriod,
} from '@uff/shared';
import { commissionPercent } from '../auth/restaurant-terms.js';
import { OrdersService } from '../orders/orders.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { VISIBLE_ORDER } from '../orders/visibility.js';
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
  suspendedAt: true,
  suspendReason: true,
  deletedAt: true,
  city: { select: { name: true } },
  owner: { select: { name: true, phone: true, email: true } },
  staff: {
    where: { role: 'RESTAURANT_OWNER' },
    select: { name: true, phone: true, email: true },
    take: 1,
  },
  _count: { select: { menuItems: { where: { archivedAt: null } } } },
} as const;

const deliveredSelect = {
  restaurantId: true,
  commissionBps: true,
  total: true,
  pointsDiscount: true,
  platformDiscount: true,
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
    private readonly payments: PaymentsService,
  ) {}

  async overview(period: ReportPeriod, date: string): Promise<AdminOverview> {
    const [overview, payments] = await Promise.all([
      this.build(period, date),
      this.paymentsSummary(period, date),
    ]);
    return { ...overview, payments };
  }

  /** Online ödemeler: dönemde alınan/iade edilen, bekleyen ve sorunlu iadeler */
  private async paymentsSummary(
    period: ReportPeriod,
    date: string,
  ): Promise<AdminPaymentsSummary> {
    const range = periodRange(period, date);
    const [
      paid,
      refunded,
      awaitingCount,
      failed,
      walletRefunded,
      refundPendingCount,
    ] = await Promise.all([
      this.prisma.order.aggregate({
        where: { paidAt: { gte: range.start, lt: range.end } },
        _count: { _all: true },
        _sum: { total: true },
      }),
      this.prisma.order.aggregate({
        where: {
          paymentStatus: 'REFUNDED',
          refundedAt: { gte: range.start, lt: range.end },
        },
        _count: { _all: true },
        _sum: { total: true },
      }),
      this.prisma.order.count({ where: { paymentStatus: 'AWAITING' } }),
      this.prisma.order.findMany({
        where: { paymentStatus: 'REFUND_FAILED' },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          code: true,
          total: true,
          customerName: true,
          customerPhone: true,
          paymentError: true,
          createdAt: true,
          restaurant: { select: { name: true } },
        },
      }),
      this.prisma.order.aggregate({
        where: {
          paymentStatus: 'WALLET_REFUNDED',
          refundedAt: { gte: range.start, lt: range.end },
        },
        _count: { _all: true },
        _sum: { total: true },
      }),
      this.prisma.order.count({ where: { paymentStatus: 'REFUND_PENDING' } }),
    ]);
    const cfg = this.payments.config();
    return {
      enabled: cfg.onlineCard,
      sandbox: cfg.sandbox,
      provider: cfg.onlineCard ? this.payments.providerName : null,
      paidCount: paid._count._all,
      paidTotal: paid._sum.total ?? 0,
      refundedCount: refunded._count._all,
      refundedTotal: refunded._sum.total ?? 0,
      walletRefundedCount: walletRefunded._count._all,
      walletRefundedTotal: walletRefunded._sum.total ?? 0,
      refundPendingCount,
      awaitingCount,
      refundFailed: failed.map((o) => ({
        orderId: o.id,
        code: o.code,
        restaurantName: o.restaurant.name,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        total: o.total,
        error: o.paymentError,
        createdAt: o.createdAt.toISOString(),
      })),
    };
  }

  /** Başarısız iadeyi tekrar dener */
  async retryRefund(
    orderId: string,
  ): Promise<{ ok: boolean; message: string }> {
    const order = await this.payments.refund(orderId);
    return order.paymentStatus === 'REFUNDED'
      ? { ok: true, message: `#${order.code} iade edildi` }
      : {
          ok: false,
          message: `#${order.code} iade edilemedi, iyzico panelinden kontrol edin`,
        };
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
        where: { restaurantId: id, ...VISIBLE_ORDER },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          code: true,
          status: true,
          paymentMethod: true,
          paymentStatus: true,
          total: true,
          pointsDiscount: true,
          platformDiscount: true,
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
      recentOrders: recent.map(({ pointsDiscount, platformDiscount, ...o }) => ({
        ...o,
        total: o.total + pointsDiscount + platformDiscount,
        createdAt: o.createdAt.toISOString(),
        deliveredAt: o.deliveredAt?.toISOString() ?? null,
      })),
      reviews: reviews.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  // ---- Restoranı askıya alma / açma / silme ----

  /**
   * Askıya alır: müşteri uygulamasında görünmez, yeni sipariş alamaz,
   * paneli kendisi açamaz. Süren siparişler tamamlanabilir.
   */
  async suspend(id: string, reason: string | null): Promise<{ ok: true }> {
    const r = await this.findLive(id);
    await this.prisma.restaurant.update({
      where: { id: r.id },
      data: {
        suspendedAt: r.suspendedAt ?? new Date(),
        suspendReason: reason,
        isOpen: false,
        scheduleOpen: null,
      },
    });
    return { ok: true };
  }

  /** Askıyı kaldırır. Restoran kapalı kalır; sahibi panelden açar (otomatik saatliyse bir dakika içinde açılır). */
  async unsuspend(id: string): Promise<{ ok: true }> {
    const r = await this.findLive(id);
    await this.prisma.restaurant.update({
      where: { id: r.id },
      data: { suspendedAt: null, suspendReason: null, scheduleOpen: null },
    });
    return { ok: true };
  }

  /**
   * Siler (soft delete): kayıt, geçmiş siparişler ve komisyon raporları için
   * korunur; restoran hiçbir yerde görünmez, panel oturumları kapanır.
   * Onay için restoranın adı birebir yazılmalıdır.
   */
  async remove(id: string, confirmName: string): Promise<{ ok: true }> {
    const r = await this.findLive(id);
    const norm = (x: string) => x.trim().toLocaleLowerCase('tr');
    if (norm(confirmName) !== norm(r.name))
      throw new BadRequestException('Onay için restoranın adını aynen yazın');
    const active = await this.prisma.order.count({
      where: {
        restaurantId: id,
        status: { in: [...ACTIVE_ORDER_STATUSES] },
        paymentStatus: { not: 'UNPAID' },
      },
    });
    if (active)
      throw new ConflictException(
        `Restoranın ${active} süren siparişi var. Önce kapatın (askıya alın), siparişler bitince silin.`,
      );
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.restaurant.update({
        where: { id },
        data: {
          deletedAt: now,
          suspendedAt: r.suspendedAt ?? now,
          isOpen: false,
          autoOpenClose: false,
          scheduleOpen: null,
        },
      }),
      this.prisma.authSession.deleteMany({
        where: { user: { restaurantId: id } },
      }),
    ]);
    return { ok: true };
  }

  // ---- Restoran bazında işlemler: komisyon, yoğun mod, siparişe aç/kapat ----

  /**
   * Restoranın ÜFF komisyon oranını değiştirir (yüzde, ör. 8.5). Yalnızca
   * bundan sonraki siparişlere uygulanır; geçmiş siparişler kendi oranıyla kalır.
   */
  async setCommission(id: string, percent: number): Promise<{ ok: true }> {
    const r = await this.findLive(id);
    await this.prisma.restaurant.update({
      where: { id: r.id },
      data: { commissionBps: Math.round(percent * 100) },
    });
    return { ok: true };
  }

  /** Yoğun mod: 0 kapatır, aksi hâlde hazırlık ve teslim süresine dakika ekler. */
  async setBusy(id: string, minutes: number): Promise<{ ok: true }> {
    const r = await this.findLive(id);
    await this.prisma.restaurant.update({
      where: { id: r.id },
      data: { busyExtraMinutes: minutes },
    });
    return { ok: true };
  }

  /**
   * Siparişe açar/kapatır (restoranın paneldeki "Siparişe aç/kapat" düğmesiyle
   * aynı). Restoran müşteri uygulamasında görünmeye devam eder. Otomatik saat
   * açıksa bu değişiklik bir sonraki açılış/kapanış saatine kadar geçerlidir.
   */
  async setOpen(id: string, isOpen: boolean): Promise<{ ok: true }> {
    const r = await this.findLive(id);
    if (isOpen && r.suspendedAt)
      throw new BadRequestException(
        'Restoran ÜFF tarafından kapatılmış (askıda). Önce "Restoranı yeniden aç" deyin.',
      );
    await this.prisma.restaurant.update({
      where: { id: r.id },
      data: { isOpen },
    });
    return { ok: true };
  }

  private async findLive(id: string) {
    const r = await this.prisma.restaurant.findUnique({
      where: { id },
      select: { id: true, name: true, suspendedAt: true, deletedAt: true },
    });
    if (!r) throw new NotFoundException('Restoran bulunamadı');
    if (r.deletedAt) throw new BadRequestException('Bu restoran silinmiş');
    return r;
  }

  private async build(
    period: ReportPeriod,
    date: string,
    onlyId?: string,
  ): Promise<AdminOverview> {
    const range = periodRange(period, date);
    const scope = onlyId
      ? { restaurantId: onlyId, ...VISIBLE_ORDER }
      : { ...VISIBLE_ORDER };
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
        // Silinenler de çekilir; dönemde siparişi yoksa aşağıda listeden çıkar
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
        where: onlyId ? { restaurantId: onlyId } : {},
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

    const allRows: AdminRestaurantRow[] = restaurants.map((r) => {
      const hours = hoursOf(r.openingHours);
      const owner = r.owner ?? r.staff[0];
      const rating = ratings.find((x) => x.restaurantId === r.id);
      const last = lastOrders.find((x) => x.restaurantId === r.id)?._max
        .createdAt;
      return {
        id: r.id,
        status: r.deletedAt
          ? 'deleted'
          : r.suspendedAt
            ? 'suspended'
            : 'active',
        suspendedAt: r.suspendedAt?.toISOString() ?? null,
        suspendReason: r.suspendReason,
        deletedAt: r.deletedAt?.toISOString() ?? null,
        name: r.name,
        slug: r.slug,
        city: r.city.name,
        address: r.address,
        phone: r.phone,
        ownerName: owner?.name ?? null,
        ownerPhone: owner?.phone ?? null,
        ownerEmail: owner?.email ?? null,
        createdAt: r.createdAt.toISOString(),
        isOpen: r.isOpen && !r.suspendedAt && !r.deletedAt,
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

    // Silinen restoran, dönemde siparişi/teslimi varsa görünür (toplamlar tutsun)
    const rows = allRows.filter(
      (r) =>
        r.status !== 'deleted' ||
        onlyId ||
        r.stats.orderCount > 0 ||
        r.stats.deliveredCount > 0 ||
        r.stats.cancelledCount + r.stats.rejectedCount > 0,
    );
    const live = rows.filter((r) => r.status !== 'deleted');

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
        restaurantCount: live.length,
        suspendedCount: live.filter((r) => r.status === 'suspended').length,
        openCount: live.filter((r) => r.isOpen).length,
        activeOrderCount: rows.reduce((s, r) => s + r.activeOrderCount, 0),
        restaurantsWithOrders: rows.filter((r) => r.stats.orderCount > 0)
          .length,
      },
      restaurants: rows,
    };
  }
}
