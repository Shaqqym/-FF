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
  campaignDiscount as campaignDiscountFor,
  canCustomerCancel,
  CUSTOMER_CANCEL_WINDOW_MINUTES,
  isCampaignLive,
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
  type RefundTarget,
  type ReportPeriod,
  periodRange,
  trDateKey,
} from '@uff/shared';
import { wasDeletedBefore } from '../account/deleted-identity.js';
import { Prisma } from '../generated/prisma/client.js';
import { PaymentsService } from '../payments/payments.service.js';
import { PushService } from '../platform/push.service.js';
import { SettingsService } from '../platform/settings.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ReferralService } from '../referral/referral.service.js';
import { PlatformCampaignsService } from '../campaigns/platform-campaigns.service.js';
import { OrdersGateway } from '../realtime/orders.gateway.js';
import { buildEarningsReport } from './earnings.js';
import { commissionPercent } from '../auth/restaurant-terms.js';
import { orderInclude, releaseOrder, toDto, type OrderRow } from './order-dto.js';
import { VISIBLE_ORDER } from './visibility.js';
import { generateOrderCode, priceOrder, PricingError } from './pricing.js';

/** Silinmiş hesabın numarası/e-postasıyla açılan hesaplar kampanyasız */
export const CAMPAIGNS_BLOCKED =
  'Bu hesap daha önce silinmiş bir hesabın bilgileriyle açıldığı için kampanyalardan yararlanamıyor.';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: OrdersGateway,
    private readonly payments: PaymentsService,
    private readonly settings: SettingsService,
    private readonly push: PushService,
    private readonly referral: ReferralService,
    private readonly platformCampaigns: PlatformCampaignsService,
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
    const online = input.paymentMethod === 'ONLINE_CARD';
    if (online) {
      this.payments.assertAvailable();
      if (!customerUserId)
        throw new BadRequestException('Online ödeme için giriş yapmalısın');
    }
    const packageRequests = input.surprisePackages ?? [];
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: input.restaurantId },
      select: {
        id: true,
        isOpen: true,
        suspendedAt: true,
        deletedAt: true,
        testOnly: true,
        deliveryFee: true,
        minOrderAmount: true,
        etaMinutes: true,
        prepMinutes: true,
        busyExtraMinutes: true,
        commissionBps: true,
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
    // Test restoranına yalnızca test hesapları sipariş verebilir
    if (
      restaurant.testOnly &&
      !(customerUserId &&
        (await this.prisma.user.findUnique({
          where: { id: customerUserId },
          select: { isTester: true },
        }))?.isTester)
    )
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

    // Silinmiş bir hesabın numarasıyla yeniden açılan hesap kampanyalardan
    // (restoran indirimi, ücretsiz teslimat) yararlanamaz.
    const customer = customerUserId
      ? await this.prisma.user.findUniqueOrThrow({
          where: { id: customerUserId },
          select: { id: true, campaignsBlocked: true },
        })
      : await this.prisma.user.upsert({
          where: { phone: input.customerPhone },
          create: {
            phone: input.customerPhone,
            name: input.customerName,
            campaignsBlocked: await wasDeletedBefore(this.prisma, {
              phone: input.customerPhone,
            }),
          },
          update: {},
          select: { id: true, campaignsBlocked: true },
        });
    const noCampaigns = customer.campaignsBlocked;

    // Kampanya yalnızca menü ürünlerine uygulanır (paketler zaten indirimli).
    // Müşteri sepette seçtiyse o, seçmediyse (eski sürüm) en iyisi; null: kampanyasız.
    const liveCampaigns = restaurant.campaigns.map((c) => ({
      ...c,
      endsAt: c.endsAt?.toISOString() ?? null,
    }));
    let campaign: { campaign: (typeof liveCampaigns)[number]; discount: number } | null = null;
    if (noCampaigns) {
      if (input.campaignId)
        throw new BadRequestException(CAMPAIGNS_BLOCKED);
    } else if (input.campaignId === undefined) {
      campaign = bestCampaign(liveCampaigns, priced.subtotal, now.getTime());
    } else if (input.campaignId) {
      const chosen = liveCampaigns.find((c) => c.id === input.campaignId);
      if (!chosen || !isCampaignLive(chosen, now.getTime()))
        throw new BadRequestException('Seçtiğin kampanya artık geçerli değil, sepetini yenile');
      const discount = campaignDiscountFor(chosen, priced.subtotal);
      if (!discount)
        throw new BadRequestException(
          `"${chosen.title}" kampanyasının koşulu sağlanmıyor, sepetini kontrol et`,
        );
      campaign = { campaign: chosen, discount };
    }
    const campaignDiscount = campaign?.discount ?? 0;
    // Ücretsiz teslimat kampanyası (yönetim panelinden açılır/kapanır)
    const delivery = noCampaigns
      ? { deliveryFee: restaurant.deliveryFee, waived: 0 }
      : await this.settings.deliveryFee(restaurant.deliveryFee);
    // ÜFF kampanyası (yönetim panelinden; ÜFF karşılar): restoran
    // kampanyasıyla birlikte, onun düşüldüğü sepet tutarı üzerinden
    let platform: Awaited<ReturnType<PlatformCampaignsService['resolveForOrder']>> = null;
    if (noCampaigns) {
      if (input.couponCode || input.platformCampaignId)
        throw new BadRequestException(CAMPAIGNS_BLOCKED);
    } else {
      platform = await this.platformCampaigns.resolveForOrder({
        customerId: customer.id,
        restaurantId: restaurant.id,
        base: subtotal - campaignDiscount,
        platformCampaignId: input.platformCampaignId,
        couponCode: input.couponCode,
      });
    }
    const platformDiscount = platform?.discount ?? 0;
    const payable =
      subtotal + delivery.deliveryFee - campaignDiscount - platformDiscount;
    if (online && payable <= 0)
      throw new BadRequestException(
        'Kampanyayla tutarın tamamı karşılanıyor, ödeme yöntemi olarak kapıda ödemeyi seç',
      );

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
          if (online && payable - pointsDiscount <= 0)
            throw new BadRequestException(
              'Tutarın tamamı puanla ödeniyor, ödeme yöntemi olarak kapıda ödemeyi seç',
            );
          const created = await tx.order.create({
            data: {
              code: generateOrderCode(),
              customerId: customer.id,
              restaurantId: restaurant.id,
              paymentMethod: input.paymentMethod,
              // Komisyon sipariş anındaki orana göre sabitlenir
              commissionBps:
                restaurant.commissionBps ??
                Math.round(commissionPercent() * 100),
              // Online ödemede restoran siparişi ödeme alınınca görür
              paymentStatus: online ? 'AWAITING' : 'NONE',
              subtotal,
              deliveryFee: delivery.deliveryFee,
              deliveryFeeWaived: delivery.waived,
              campaignDiscount,
              campaignId: campaign?.campaign.id ?? null,
              campaignTitle: campaign?.campaign.title ?? null,
              pointsUsed,
              pointsDiscount,
              platformCampaignId: platform?.campaign.id ?? null,
              platformCampaignTitle: platform?.campaign.title ?? null,
              platformDiscount,
              platformCashback: platform?.cashback ?? 0,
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
    if (!online) this.gateway.emitOrderCreated(dto);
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

  /**
   * Müşteri siparişini ilk CUSTOMER_CANCEL_WINDOW_MINUTES dakika içinde iptal
   * eder (kurye yola çıkmadıysa). Online ödenmişse iade kartına ya da
   * müşterinin seçimiyle ÜFF Cüzdan'a yapılır.
   */
  async cancelByCustomer(
    id: string,
    customerId: string,
    refundTo: RefundTarget = 'CARD',
  ): Promise<OrderDto> {
    const current = await this.prisma.order.findUnique({
      where: { id },
      select: { status: true, customerId: true, paymentStatus: true, createdAt: true },
    });
    if (!current || current.customerId !== customerId)
      throw new NotFoundException('Sipariş bulunamadı');
    // Ödeme sayfasından vazgeçti: ödenmedi olarak kapanır (son anda ödendiyse
    // aşağıdaki normal iptal + iade akışına devam eder)
    if (current.paymentStatus === 'AWAITING') {
      if (await this.payments.abandon(id)) return this.get(id);
      const fresh = await this.prisma.order.findUniqueOrThrow({
        where: { id },
        select: { status: true, paymentStatus: true, createdAt: true },
      });
      if (fresh.paymentStatus === 'AWAITING')
        throw new BadRequestException(
          'Ödeme durumu şu an doğrulanamadı, biraz sonra tekrar dene',
        );
      Object.assign(current, fresh);
    }
    if (!canCustomerCancel(current))
      throw new BadRequestException(
        current.status === 'PENDING' ||
          current.status === 'ACCEPTED' ||
          current.status === 'PREPARING'
          ? `Sipariş ${CUSTOMER_CANCEL_WINDOW_MINUTES} dakikadan önce verildiği için artık uygulamadan iptal edilemez. Restoranı arayabilirsin.`
          : 'Bu sipariş artık iptal edilemez.',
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
        'Siparişin durumu az önce değişti, sayfayı yenileyip tekrar dene.',
      );
    let dto = await this.get(id);
    this.gateway.emitStatusChanged(dto.id, dto.restaurant.id, dto.status);
    if (dto.paymentStatus === 'PAID')
      dto =
        refundTo === 'WALLET'
          ? await this.payments.refundToWallet(id, customerId)
          : await this.payments.refund(id);
    return dto;
  }

  /** Restoran iptal ettiyse müşteri iadesini kartına mı cüzdana mı istediğini seçer */
  async chooseRefund(id: string, customerId: string, refundTo: RefundTarget): Promise<OrderDto> {
    const order = await this.prisma.order.findUnique({
      where: { id },
      select: { customerId: true, paymentStatus: true },
    });
    if (!order || order.customerId !== customerId)
      throw new NotFoundException('Sipariş bulunamadı');
    if (order.paymentStatus !== 'REFUND_PENDING')
      throw new BadRequestException('Bu siparişin iadesi zaten yapıldı');
    return refundTo === 'WALLET'
      ? this.payments.refundToWallet(id, customerId)
      : this.payments.refund(id);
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
      where = {
        restaurantId,
        ...VISIBLE_ORDER,
        status: { in: [...ACTIVE_ORDER_STATUSES] },
      };
    } else if (scope === 'recent') {
      where = {
        restaurantId,
        ...VISIBLE_ORDER,
        status: { notIn: [...ACTIVE_ORDER_STATUSES] },
        updatedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      };
    } else {
      const { start, end } = periodRange('day', date);
      where = {
        restaurantId,
        ...VISIBLE_ORDER,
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
          platformDiscount: true,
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
          ...VISIBLE_ORDER,
          status: { in: ['CANCELLED', 'REJECTED'] },
          updatedAt: { gte: range.start, lt: range.end },
        },
        _count: { _all: true },
      }),
    ]);
    // Puanla ödenen kısım ve ÜFF kampanyası indirimi restorana platformca
    // ödenir: kazanca dahil
    return buildEarningsReport(
      period,
      range,
      delivered.map(({ pointsDiscount, platformDiscount, ...r }) => ({
        ...r,
        total: r.total + pointsDiscount + platformDiscount,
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
      select: { status: true, restaurantId: true, paymentStatus: true, customerId: true },
    });
    if (
      !current ||
      current.restaurantId !== restaurantId ||
      current.paymentStatus === 'AWAITING' ||
      current.paymentStatus === 'UNPAID'
    )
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

    let dto = await this.get(id);
    this.gateway.emitStatusChanged(dto.id, dto.restaurant.id, dto.status);
    // Online ödenmiş sipariş iptal/ret edildiyse müşteriye iade tercihi sorulur
    // (kart ya da ÜFF Cüzdan); süresinde seçmezse kartına iade edilir.
    if (
      (status === 'CANCELLED' || status === 'REJECTED') &&
      dto.paymentStatus === 'PAID'
    )
      dto = await this.payments.askRefundChoice(id);
    // Davetle gelen müşterinin ilk uygun siparişi: davet edene ödül (bir kez)
    if (status === 'DELIVERED') {
      await this.referral.rewardIfEligible(id);
      await this.platformCampaigns.cashbackIfEligible(id);
    }
    this.notifyStatus(dto, current.customerId);
    return dto;
  }

  /** Müşteriye durum bildirimi (yola çıktı, teslim edildi, iptal/ret) */
  private notifyStatus(dto: OrderDto, customerId: string) {
    const name = dto.restaurant.name;
    let msg: { title: string; body: string } | null = null;
    if (dto.status === 'ON_THE_WAY')
      msg = {
        title: '🛵 Siparişin yola çıktı',
        body: `${name} siparişini kuryeye verdi${dto.courierName ? ` (${dto.courierName})` : ''}. Afiyet olsun şimdiden!`,
      };
    else if (dto.status === 'DELIVERED')
      msg = {
        title: '✅ Siparişin teslim edildi',
        body: `${name} siparişin teslim edildi. Oyun hakkın açıldı, oyna ve 10 ÜFFpara kazan! 🎮`,
      };
    else if (dto.status === 'CANCELLED' || dto.status === 'REJECTED')
      msg = {
        title: dto.status === 'REJECTED' ? '😔 Sipariş reddedildi' : '❌ Sipariş iptal edildi',
        body:
          dto.paymentStatus === 'REFUND_PENDING'
            ? `${name} siparişini karşılayamadı. İadeni kartına mı ÜFF Cüzdan'a mı istersin? Seçmek için dokun.`
            : `${name} siparişini karşılayamadı.`,
      };
    if (!msg) return;
    this.push.fire(
      this.push.toUsers([customerId], { ...msg, data: { type: 'order', orderId: dto.id } }),
    );
  }
}
