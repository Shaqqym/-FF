import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ACTIVE_ORDER_STATUSES,
  ORDER_STATUS_LABELS_TR,
  canRestaurantTransition,
  type CreateOrderRequest,
  type OrderDto,
  type OrderStatus,
} from '@uff/shared';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrdersGateway } from '../realtime/orders.gateway.js';
import { generateOrderCode, priceOrder, PricingError } from './pricing.js';

const orderInclude = {
  restaurant: { select: { id: true, name: true } },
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
  };
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: OrdersGateway,
  ) {}

  async create(input: CreateOrderRequest): Promise<OrderDto> {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: input.restaurantId },
      select: {
        id: true,
        isOpen: true,
        deliveryFee: true,
        minOrderAmount: true,
        menuItems: {
          where: { id: { in: input.items.map((i) => i.menuItemId) } },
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

    // Giriş (SMS doğrulama) gelene kadar müşteri telefon numarasıyla tanınır.
    const customer = await this.prisma.user.upsert({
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

  /** Restoran paneli: aktif siparişler veya son 24 saatte kapananlar. */
  async listForRestaurant(
    restaurantId: string,
    scope: 'active' | 'recent',
  ): Promise<OrderDto[]> {
    const where: Prisma.OrderWhereInput =
      scope === 'active'
        ? { restaurantId, status: { in: [...ACTIVE_ORDER_STATUSES] } }
        : {
            restaurantId,
            status: { notIn: [...ACTIVE_ORDER_STATUSES] },
            updatedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
          };
    const orders = await this.prisma.order.findMany({
      where,
      include: orderInclude,
      orderBy: { createdAt: scope === 'active' ? 'asc' : 'desc' },
      take: 100,
    });
    return orders.map(toDto);
  }

  async updateStatus(id: string, status: OrderStatus): Promise<OrderDto> {
    const current = await this.prisma.order.findUnique({
      where: { id },
      select: { status: true },
    });
    if (!current) throw new NotFoundException('Sipariş bulunamadı');
    if (!canRestaurantTransition(current.status, status)) {
      throw new BadRequestException(
        `"${ORDER_STATUS_LABELS_TR[current.status]}" durumundaki sipariş "${ORDER_STATUS_LABELS_TR[status]}" yapılamaz`,
      );
    }

    // Aynı anda iki kişi butona basarsa yalnızca biri geçer.
    const { count } = await this.prisma.order.updateMany({
      where: { id, status: current.status },
      data: { status },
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
