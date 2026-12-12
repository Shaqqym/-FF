import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ACTIVE_ORDER_STATUSES,
  ORDER_STATUS_LABELS_TR,
  bestCampaign,
  canCustomerCancel,
  canRestaurantTransition,
  effectiveTimes,
  MAX_PACKAGES_PER_ORDER,
  pointsToKurus,
  servesArea,
  usablePoints,
  type CourierDto,
  type CreateOrderRequest,
  type OrderDto,
  type EarningsReport,
  type OrderStatus,
  type ReportPeriod,
  periodRange,
  trDateKey,
} from '@uff/shared';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrdersGateway } from '../realtime/orders.gateway.js';
import { buildEarningsReport } from './earnings.js';
import { generateOrderCode, priceOrder, PricingError } from './pricing.js';

const orderInclude = {
  restaurant: {
    select: {
      id: true,
      name: true,
      address: true,
      phone: true,
      // Restoran telefonu girilmemişse müşteri yetkilinin cep telefonunu arar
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

type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;
type Tx = Prisma.TransactionClient;

function toDto(order: OrderRow): OrderDto {
  const {
    customerId: _c,
    restaurantId: _r,
    campaignId: _cid,
    review,
    restaurant: { staff, ...restaurant },
    ...rest
  } = order;
  return {
    ...rest,
    restaurant: {
      ...restaurant,
      phone: restaurant.phone ?? staff[0]?.phone ?? null,
    },
    reviewed: !!review,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    deliveredAt: order.deliveredAt?.toISOString() ?? null,
    preparingAt: order.preparingAt?.toISOString() ?? null,
    onTheWayAt: order.onTheWayAt?.toISOString() ?? null,
  };
}

/**
 * İptal/ret: kullanılan puanları iade eder, sürpriz paket adetlerini geri koyar.
 * Siparişin durumu değiştirildikten sonra aynı işlem içinde çağrılır.
 */
async function releaseOrder(tx: Tx, orderId: string) {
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

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: OrdersGateway,
  ) {}

  /**
   * Siparişi oluşturur. Müşteri giriş yaptıysa sipariş hesabına bağlanır;
   * yapmadıysa (eski sürüm uygulama) telefon numarasıyla tanınır.
   */
  async create(
    input: CreateOrderRequest,
    customerUserId: string | null = null,
  ): Promise<OrderDto> {
    const now = new Date();
    const packageRequests = input.surprisePackages ?? [];
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: input.restaurantId },
      select: {
        id: true,
        isOpen: true,
        suspendedAt: true,
        deletedAt: true,
        deliveryFee: true,
        minOrderAmount: true,
        etaMinutes: true,
        prepMinutes: true,
        busyExtraMinutes: true,
        deliveryAreas: true,
        menuItems: {
          where: {
            id: { in: input.items.map((i) => i.menuItemId) },
            archivedAt: null,
          },
          select: { id: true, name: true, price: true, available: true },
        },
        campaigns: {
          where: {
            active: true,
            OR: [{ endsAt: null }, { endsAt: { gt: now } }],
          },
        },
        surprisePackages: {
          where: { id: { in: packageRequests.map((p) => p.packageId) } },
        },
      },
    });
    if (!restaurant || restaurant.deletedAt)
      throw new NotFoundException('Restoran bulunamadı');
    if (!restaurant.isOpen || restaurant.suspendedAt)
      throw new BadRequestException('Restoran şu an sipariş almıyor');
    if (restaurant.deliveryAreas.length && !input.deliveryArea)
      throw new BadRequestException(
        'Teslimat mahalleni seç. Seçenek görünmüyorsa uygulamayı güncelle.',
      );
    if (!servesArea(restaurant.deliveryAreas, input.deliveryArea))
      throw new BadRequestException(
        `Bu restoran ${input.deliveryArea} bölgesine teslimat yapmıyor`,
      );

    let priced;
    try {
      // Minimum tutar aşağıda paketlerle birlikte kontrol edilir
      priced = input.items.length
        ? priceOrder(input.items, restaurant.menuItems, restaurant.deliveryFee, 0)
        : { lines: [], subtotal: 0 };
    } catch (e) {
      if (e instanceof PricingError) throw new BadRequestException(e.message);
      throw e;
    }

    // Sürpriz paketler (aynı paket birden çok satırda gelirse birleştirilir)
    const packageQty = new Map<string, number>();
    for (const p of packageRequests)
      packageQty.set(p.packageId, (packageQty.get(p.packageId) ?? 0) + p.quantity);
    const packageLines: {
      surprisePackageId: string;
      name: string;
      quantity: number;
      unitPrice: number;
    }[] = [];
    for (const [packageId, quantity] of packageQty) {
      const pkg = restaurant.surprisePackages.find((p) => p.id === packageId);
      if (!pkg) throw new BadRequestException('Sürpriz paket bulunamadı');
      if (pkg.cancelledAt || pkg.availableUntil <= now)
        throw new BadRequestException(`"${pkg.title}" artık satışta değil`);
      if (quantity > MAX_PACKAGES_PER_ORDER)
        throw new BadRequestException(
          `Bir sürpriz paketten en fazla ${MAX_PACKAGES_PER_ORDER} adet alınabilir`,
        );
      if (pkg.remaining < quantity)
        throw new BadRequestException(
          pkg.remaining
            ? `"${pkg.title}" için yalnızca ${pkg.remaining} adet kaldı`
            : `"${pkg.title}" tükendi`,
        );
      packageLines.push({
        surprisePackageId: pkg.id,
        name: `🎁 ${pkg.title}`,
        quantity,
        unitPrice: pkg.price,
      });
    }
    const packagesSubtotal = packageLines.reduce(
      (s, l) => s + l.unitPrice * l.quantity,
      0,
    );
    const subtotal = priced.subtotal + packagesSubtotal;
    if (subtotal < restaurant.minOrderAmount)
      throw new BadRequestException(
        'Sepet tutarı restoranın minimum sipariş tutarının altında',
      );

    // Kampanya yalnızca menü ürünlerine uygulanır (paketler zaten indirimli)
    const campaign = bestCampaign(
      restaurant.campaigns.map((c) => ({
        ...c,
        endsAt: c.endsAt?.toISOString() ?? null,
      })),
      priced.subtotal,
      now.getTime(),
    );
    const campaignDiscount = campaign?.discount ?? 0;
    const payable = subtotal + restaurant.deliveryFee - campaignDiscount;

    const customer = customerUserId
      ? { id: customerUserId }
      : await this.prisma.user.upsert({
          where: { phone: input.customerPhone },
          create: { phone: input.customerPhone, name: input.customerName },
          update: {},
          select: { id: true },
        });

    const blocked = await this.prisma.customerBlock.findUnique({
      where: {
        restaurantId_customerId: {
          restaurantId: restaurant.id,
          customerId: customer.id,
        },
      },
      select: { id: true },
    });
    if (blocked)
      throw new ForbiddenException(
        'Bu restoran şu an senden sipariş alamıyor. Başka bir restoran deneyebilirsin.',
      );

    const times = effectiveTimes(restaurant);

    let order: OrderRow | undefined;
    for (let attempt = 0; !order; attempt++) {
      try {
        order = await this.prisma.$transaction(async (tx) => {
          // Puanla ödeme: yalnızca girişli müşteri, bakiye en az 100 puan
          let pointsUsed = 0;
          if (input.usePoints && customerUserId) {
            const user = await tx.user.findUnique({
              where: { id: customerUserId },
              select: { pointsBalance: true },
            });
            pointsUsed = usablePoints(user?.pointsBalance ?? 0, payable);
            if (!pointsUsed)
              throw new BadRequestException(
                'Puanla ödemek için cüzdanında en az 100 puan olmalı',
              );
            const { count } = await tx.user.updateMany({
              where: { id: customerUserId, pointsBalance: { gte: pointsUsed } },
              data: { pointsBalance: { decrement: pointsUsed } },
            });
            if (!count)
              throw new BadRequestException('Puan bakiyen değişti, tekrar dene');
          }
          for (const line of packageLines) {
            const { count } = await tx.surprisePackage.updateMany({
              where: {
                id: line.surprisePackageId,
                remaining: { gte: line.quantity },
              },
              data: { remaining: { decrement: line.quantity } },
            });
            if (!count)
              throw new BadRequestException(
                `${line.name.replace('🎁 ', '')} az önce tükendi`,
              );
          }
          const pointsDiscount = pointsToKurus(pointsUsed);
          const created = await tx.order.create({
            data: {
              code: generateOrderCode(),
              customerId: customer.id,
              restaurantId: restaurant.id,
              paymentMethod: input.paymentMethod,
              subtotal,
              deliveryFee: restaurant.deliveryFee,
              campaignDiscount,
              campaignId: campaign?.campaign.id ?? null,
              campaignTitle: campaign?.campaign.title ?? null,
              pointsUsed,
              pointsDiscount,
              total: payable - pointsDiscount,
              prepMinutes: times.prepMinutes,
              etaMinutes: times.etaMinutes,
              customerName: input.customerName,
              customerPhone: input.customerPhone,
              deliveryAddress: input.deliveryAddress,
              deliveryArea: input.deliveryArea ?? null,
              note: input.note || null,
              items: { create: [...priced.lines, ...packageLines] },
            },
            include: orderInclude,
          });
          if (pointsUsed)
            await tx.pointTransaction.create({
              data: {
                userId: customer.id,
                amount: -pointsUsed,
                reason: 'ORDER_PAYMENT',
                orderId: created.id,
              },
            });
          return created;
        });
      } catch (e) {
        // Sipariş kodu çakışırsa yeni kodla tekrar dene
        const codeClash =
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === 'P2002' &&
          attempt < 4;
        if (!codeClash) throw e;
      }
    }

    const dto = toDto(order);
    this.gateway.emitOrderCreated(dto);
    return dto;
  }

  async get(id: string): Promise<OrderDto> {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: orderInclude,
    });
    if (!order) throw new NotFoundException('Sipariş bulunamadı');
    return toDto(order);
  }

  /** Müşterinin siparişleri, en yenisi önce. */
  async listForCustomer(customerId: string): Promise<OrderDto[]> {
    const orders = await this.prisma.order.findMany({
      where: { customerId },
      include: orderInclude,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return orders.map(toDto);
  }

  /** Müşteri, restoran onaylamadan siparişini iptal eder. */
  async cancelByCustomer(id: string, customerId: string): Promise<OrderDto> {
    const current = await this.prisma.order.findUnique({
      where: { id },
      select: { status: true, customerId: true },
    });
    if (!current || current.customerId !== customerId)
      throw new NotFoundException('Sipariş bulunamadı');
    if (!canCustomerCancel(current.status))
      throw new BadRequestException(
        'Restoran siparişi onayladı, artık uygulamadan iptal edilemez. Restoranı arayın.',
      );
    const count = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id, status: current.status },
        data: { status: 'CANCELLED' },
      });
      if (count) await releaseOrder(tx, id);
      return count;
    });
    if (count === 0)
      throw new BadRequestException(
        'Restoran siparişi az önce onayladı, artık uygulamadan iptal edilemez.',
      );
    const dto = await this.get(id);
    this.gateway.emitStatusChanged(dto.id, dto.restaurant.id, dto.status);
    return dto;
  }

  /**
   * Restoran paneli:
   * - active: süren siparişler
   * - recent: son 24 saatte kapananlar
   * - history: verilen günde (Türkiye saati) verilmiş ve kapanmış siparişler
   */
  async listForRestaurant(
    restaurantId: string,
    scope: 'active' | 'recent' | 'history',
    date: string = trDateKey(),
  ): Promise<OrderDto[]> {
    let where: Prisma.OrderWhereInput;
    if (scope === 'active') {
      where = { restaurantId, status: { in: [...ACTIVE_ORDER_STATUSES] } };
    } else if (scope === 'recent') {
      where = {
        restaurantId,
        status: { notIn: [...ACTIVE_ORDER_STATUSES] },
        updatedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      };
    } else {
      const { start, end } = periodRange('day', date);
      where = {
        restaurantId,
        status: { notIn: [...ACTIVE_ORDER_STATUSES] },
        createdAt: { gte: start, lt: end },
      };
    }
    const orders = await this.prisma.order.findMany({
      where,
      include: orderInclude,
      orderBy: { createdAt: scope === 'active' ? 'asc' : 'desc' },
      take: scope === 'history' ? 500 : 100,
    });
    return orders.map(toDto);
  }

  /** Kazanç raporu: dönem içinde teslim edilen siparişler (Türkiye saati). */
  async earnings(
    restaurantId: string,
    period: ReportPeriod,
    date: string = trDateKey(),
  ): Promise<EarningsReport> {
    const range = periodRange(period, date);
    const [delivered, closed] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          restaurantId,
          status: 'DELIVERED',
          deliveredAt: { gte: range.start, lt: range.end },
        },
        select: {
          total: true,
          pointsDiscount: true,
          subtotal: true,
          deliveryFee: true,
          paymentMethod: true,
          deliveredAt: true,
        },
      }),
      this.prisma.order.groupBy({
        by: ['status'],
        where: {
          restaurantId,
          status: { in: ['CANCELLED', 'REJECTED'] },
          updatedAt: { gte: range.start, lt: range.end },
        },
        _count: { _all: true },
      }),
    ]);
    // Puanla ödenen kısım restorana platformca ödenir: kazanca dahil
    return buildEarningsReport(
      period,
      range,
      delivered.map(({ pointsDiscount, ...r }) => ({
        ...r,
        total: r.total + pointsDiscount,
      })),
      closed,
    );
  }

  /** Restoran siparişini ilerletir; başka restoranın siparişi "bulunamadı" sayılır. */
  async updateStatus(
    id: string,
    status: OrderStatus,
    restaurantId: string,
    courier: CourierDto | null = null,
  ): Promise<OrderDto> {
    const current = await this.prisma.order.findUnique({
      where: { id },
      select: { status: true, restaurantId: true },
    });
    if (!current || current.restaurantId !== restaurantId)
      throw new NotFoundException('Sipariş bulunamadı');
    if (!canRestaurantTransition(current.status, status)) {
      throw new BadRequestException(
        `"${ORDER_STATUS_LABELS_TR[current.status]}" durumundaki sipariş "${ORDER_STATUS_LABELS_TR[status]}" yapılamaz`,
      );
    }

    // Aynı anda iki kişi butona basarsa yalnızca biri geçer.
    const now = new Date();
    const count = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id, status: current.status },
        data: {
          status,
          ...(status === 'DELIVERED' ? { deliveredAt: now } : {}),
          ...(status === 'PREPARING' ? { preparingAt: now } : {}),
          ...(status === 'ON_THE_WAY'
            ? {
                onTheWayAt: now,
                courierName: courier?.name ?? null,
                courierPhone: courier?.phone ?? null,
              }
            : {}),
        },
      });
      if (count && (status === 'CANCELLED' || status === 'REJECTED'))
        await releaseOrder(tx, id);
      return count;
    });
    if (count === 0)
      throw new ConflictException(
        'Sipariş az önce güncellendi, sayfayı yenileyin',
      );

    const dto = await this.get(id);
    this.gateway.emitStatusChanged(dto.id, dto.restaurant.id, dto.status);
    return dto;
  }
}
