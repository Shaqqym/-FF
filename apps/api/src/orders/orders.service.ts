import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ACTIVE_ORDER_STATUSES,
  ORDER_STATUS_LABELS_TR,
  canCustomerCancel,
  canRestaurantTransition,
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
  restaurant: { select: { id: true, name: true, address: true, phone: true } },
  items: {
    select: {
      id: true,
      menuItemId: true,
      name: true,
      quantity: true,
      unitPrice: true,
    },
  },
} as const;

type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

function toDto(order: OrderRow): OrderDto {
  const { customerId: _c, restaurantId: _r, ...rest } = order;
  return {
    ...rest,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    deliveredAt: order.deliveredAt?.toISOString() ?? null,
  };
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
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: input.restaurantId },
      select: {
        id: true,
        isOpen: true,
        deliveryFee: true,
        minOrderAmount: true,
        menuItems: {
          where: {
            id: { in: input.items.map((i) => i.menuItemId) },
            archivedAt: null,
          },
          select: { id: true, name: true, price: true, available: true },
        },
      },
    });
    if (!restaurant) throw new NotFoundException('Restoran bulunamadı');
    if (!restaurant.isOpen)
      throw new BadRequestException('Restoran şu an sipariş almıyor');

    let priced;
    try {
      priced = priceOrder(
        input.items,
        restaurant.menuItems,
        restaurant.deliveryFee,
        restaurant.minOrderAmount,
      );
    } catch (e) {
      if (e instanceof PricingError) throw new BadRequestException(e.message);
      throw e;
    }

    const customer = customerUserId
      ? { id: customerUserId }
      : await this.prisma.user.upsert({
          where: { phone: input.customerPhone },
          create: { phone: input.customerPhone, name: input.customerName },
          update: {},
          select: { id: true },
        });

    let order: OrderRow | undefined;
    for (let attempt = 0; !order; attempt++) {
      try {
        order = await this.prisma.order.create({
          data: {
            code: generateOrderCode(),
            customerId: customer.id,
            restaurantId: restaurant.id,
            paymentMethod: input.paymentMethod,
            subtotal: priced.subtotal,
            deliveryFee: priced.deliveryFee,
            total: priced.total,
            customerName: input.customerName,
            customerPhone: input.customerPhone,
            deliveryAddress: input.deliveryAddress,
            note: input.note || null,
            items: { create: priced.lines },
          },
          include: orderInclude,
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
    const { count } = await this.prisma.order.updateMany({
      where: { id, status: current.status },
      data: { status: 'CANCELLED' },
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
    return buildEarningsReport(period, range, delivered, closed);
  }

  /** Restoran siparişini ilerletir; başka restoranın siparişi "bulunamadı" sayılır. */
  async updateStatus(
    id: string,
    status: OrderStatus,
    restaurantId: string,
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
    const { count } = await this.prisma.order.updateMany({
      where: { id, status: current.status },
      data: {
        status,
        ...(status === 'DELIVERED' ? { deliveredAt: new Date() } : {}),
      },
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
