import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  kurusToPoints,
  ONLINE_PAYMENT_TIMEOUT_MINUTES,
  REFUND_CHOICE_HOURS,
  type OrderDto,
  type PaymentConfigDto,
  type SavedCardsResponse,
  type StartPaymentResponse,
} from '@uff/shared';
import { orderInclude, releaseOrder, toDto, type OrderRow } from '../orders/order-dto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrdersGateway } from '../realtime/orders.gateway.js';
import {
  PAYMENT_PROVIDER,
  PaymentProviderError,
  type PaymentProvider,
} from './payment-provider.js';

/** Sunucunun kendi IP'si yerine iyzico'ya gönderilen (zorunlu alan) */
const SERVER_IP = '127.0.0.1';

/**
 * Online kartla ödeme akışı:
 * 1. Müşteri ONLINE_CARD ile sipariş verir → sipariş AWAITING (restoran görmez).
 * 2. Uygulama POST /orders/:id/payment ile ödeme sayfasını açar.
 * 3. Sağlayıcı müşteriyi /payments/iyzico/callback'e döndürür; sunucu sonucu
 *    sağlayıcıya sorarak doğrular, tutar tutarsa PAID → restorana düşer.
 * 4. Süresinde ödenmeyen sipariş iptal edilir (UNPAID), puan/paket iade olur.
 * 5. Ödenmiş sipariş iptal/ret olursa para otomatik iade edilir.
 */
@Injectable()
export class PaymentsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentsService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: OrdersGateway,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.VITEST) return;
    if (this.provider.configured)
      this.logger.log(
        `Online ödeme açık: ${this.provider.name}${this.provider.sandbox ? ' (TEST ortamı)' : ''}`,
      );
    this.timer = setInterval(() => void this.tick(), 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  config(): PaymentConfigDto {
    return {
      onlineCard: this.provider.configured,
      sandbox: this.provider.sandbox,
    };
  }

  /** Hesabım > Kayıtlı kartlarım: kartlar ödeme kuruluşunda saklanır */
  async savedCards(customerId: string): Promise<SavedCardsResponse> {
    const available = this.provider.configured && !!this.provider.listCards;
    const user = await this.prisma.user.findUnique({
      where: { id: customerId },
      select: { iyzicoCardUserKey: true },
    });
    const key = user?.iyzicoCardUserKey;
    if (!available || !key) return { available, cards: [] };
    try {
      return { available, cards: await this.provider.listCards!(key) };
    } catch (e) {
      this.logger.warn(`Kayıtlı kartlar alınamadı: ${String(e)}`);
      throw new ServiceUnavailableException(
        'Kayıtlı kartların şu an alınamadı, biraz sonra tekrar dene',
      );
    }
  }

  async deleteCard(customerId: string, cardToken: string): Promise<SavedCardsResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: customerId },
      select: { iyzicoCardUserKey: true },
    });
    const key = user?.iyzicoCardUserKey;
    if (!key || !this.provider.deleteCard) throw new NotFoundException('Kart bulunamadı');
    // Kartın bu müşteriye ait olduğu, sağlayıcıdaki listesinden doğrulanır
    const cards = await this.savedCards(customerId);
    if (!cards.cards.some((c) => c.token === cardToken))
      throw new NotFoundException('Kart bulunamadı');
    try {
      await this.provider.deleteCard(key, cardToken);
    } catch (e) {
      throw new BadRequestException((e as Error).message || 'Kart silinemedi');
    }
    return this.savedCards(customerId);
  }

  /**
   * Hesap silinirken: ödeme kuruluşunda saklanan tüm kartları siler.
   * Başarısız olan kart sayısını döner (hesap silme yine de sürer).
   */
  async forgetAllCards(customerId: string): Promise<number> {
    const user = await this.prisma.user.findUnique({
      where: { id: customerId },
      select: { iyzicoCardUserKey: true },
    });
    const key = user?.iyzicoCardUserKey;
    if (!key || !this.provider.configured || !this.provider.listCards || !this.provider.deleteCard)
      return 0;
    let failed = 0;
    try {
      for (const card of await this.provider.listCards(key)) {
        try {
          await this.provider.deleteCard(key, card.token);
        } catch (e) {
          failed++;
          this.logger.warn(`Hesap silme: kart silinemedi: ${String(e)}`);
        }
      }
    } catch (e) {
      failed++;
      this.logger.warn(`Hesap silme: kartlar alınamadı: ${String(e)}`);
    }
    return failed;
  }

  get providerName() {
    return this.provider.name;
  }

  /** Sipariş verilirken: online ödeme kullanılabilir mi */
  assertAvailable() {
    if (!this.provider.configured)
      throw new BadRequestException(
        'Online kartla ödeme şu an kullanılamıyor, kapıda ödemeyi seç',
      );
  }

  /** Müşteri ödeme sayfasını açar (yeniden denemede yeni sayfa açılır). */
  async start(
    orderId: string,
    customerId: string,
    ip: string,
    apiBaseUrl: string,
  ): Promise<StartPaymentResponse> {
    this.assertAvailable();
    let order = await this.ownAwaiting(orderId, customerId);
    // Önceki ödeme sayfasında ödendiyse yeni sayfa açma
    if (order.paymentToken) {
      const settled = await this.settle(order.paymentToken).catch(() => null);
      if (settled && settled.paymentStatus !== 'AWAITING')
        throw new BadRequestException(
          settled.paymentStatus === 'PAID'
            ? 'Bu siparişin ödemesi zaten alındı'
            : 'Bu siparişin ödeme süresi doldu',
        );
      order = await this.ownAwaiting(orderId, customerId);
    }
    const user = await this.prisma.user.findUnique({
      where: { id: customerId },
      select: { email: true, createdAt: true, iyzicoCardUserKey: true },
    });
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: order.restaurant.id },
      select: { city: { select: { name: true } } },
    });
    try {
      const session = await this.provider.createCheckout({
        orderId: order.id,
        orderCode: order.code,
        amount: order.total,
        callbackUrl: `${apiBaseUrl}/api/payments/${this.provider.name.toLowerCase()}/callback`,
        buyer: {
          id: customerId,
          name: order.customerName,
          phone: order.customerPhone,
          email: user?.email ?? null,
          ip: ip || SERVER_IP,
          registeredAt: user?.createdAt ?? new Date(),
          cardUserKey: user?.iyzicoCardUserKey ?? null,
        },
        address: {
          city: restaurant?.city.name ?? 'Isparta',
          text: [order.deliveryArea, order.deliveryAddress].filter(Boolean).join(', '),
        },
        restaurantName: order.restaurant.name,
      });
      await this.prisma.order.update({
        where: { id: order.id },
        data: {
          paymentToken: session.token,
          paymentProvider: this.provider.name,
          paymentError: null,
        },
      });
      return { paymentPageUrl: session.paymentPageUrl };
    } catch (e) {
      if (e instanceof PaymentProviderError)
        throw new ServiceUnavailableException(e.message);
      throw e;
    }
  }

  /** Sağlayıcının dönüşü (müşterinin tarayıcısı üzerinden) */
  async handleCallback(token: string): Promise<OrderDto | null> {
    if (!token) return null;
    return this.settle(token);
  }

  /** Uygulama ödeme sayfası kapanınca sonucu sorar. */
  async check(orderId: string, customerId: string): Promise<OrderDto> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: orderInclude,
    });
    if (!order || order.customerId !== customerId)
      throw new NotFoundException('Sipariş bulunamadı');
    if (order.paymentStatus === 'AWAITING' && order.paymentToken) {
      const settled = await this.settle(order.paymentToken).catch((e) => {
        this.logger.warn(`Ödeme sonucu sorulamadı: ${String(e)}`);
        return null;
      });
      if (settled) return settled;
    }
    return toDto(order);
  }

  /**
   * Ödeme sonucunu sağlayıcıdan sorar ve siparişe işler. Aynı token için
   * defalarca çağrılabilir (callback + uygulama + zamanlayıcı).
   */
  async settle(token: string): Promise<OrderDto | null> {
    const order = await this.prisma.order.findUnique({
      where: { paymentToken: token },
      include: orderInclude,
    });
    if (!order) return null;
    if (order.paymentStatus !== 'AWAITING' && order.paymentStatus !== 'UNPAID')
      return toDto(order);

    const result = await this.provider.retrieveCheckout(token);
    // Müşteri kartını kaydettiyse kart saklama anahtarı hesabına yazılır
    if (result.cardUserKey && order.customerId)
      await this.prisma.user.updateMany({
        where: { id: order.customerId, iyzicoCardUserKey: null },
        data: { iyzicoCardUserKey: result.cardUserKey },
      });
    if (result.status === 'PENDING') return toDto(order);
    if (result.status === 'FAILURE') {
      await this.prisma.order.updateMany({
        where: { id: order.id, paymentStatus: 'AWAITING' },
        data: { paymentError: result.errorMessage?.slice(0, 300) ?? 'Ödeme başarısız' },
      });
      return this.reload(order.id);
    }

    const amountOk = result.paidAmount === order.total;
    const sameOrder = !result.orderId || result.orderId === order.id;
    if (!amountOk || !sameOrder) {
      // Olmaması gereken durum: para çekildi ama tutar/sipariş tutmuyor → iade
      this.logger.error(
        `Ödeme tutmadı: sipariş ${order.code}, beklenen ${order.total}, çekilen ${result.paidAmount}, sepet ${result.orderId}`,
      );
      await this.prisma.order.update({
        where: { id: order.id },
        data: { paymentId: result.paymentId },
      });
      await this.cancelAndRefund(order.id, result.paymentId);
      return this.reload(order.id);
    }

    const now = new Date();
    const { count } = await this.prisma.order.updateMany({
      where: { id: order.id, paymentStatus: 'AWAITING', status: 'PENDING' },
      data: {
        paymentStatus: 'PAID',
        paidAt: now,
        paymentId: result.paymentId,
        paymentError: null,
        // Restoranın bekleme süresi ödeme anından başlar
        createdAt: now,
      },
    });
    if (count) {
      const dto = await this.reload(order.id);
      this.logger.log(`Ödeme alındı: sipariş ${dto.code}`);
      this.gateway.emitOrderCreated(dto);
      this.gateway.emitStatusChanged(dto.id, dto.restaurant.id, dto.status);
      return dto;
    }
    // Süresi dolmuş ya da iptal edilmiş siparişe geç gelen ödeme → iade
    const current = await this.reload(order.id);
    if (current.paymentStatus === 'UNPAID') {
      this.logger.warn(`Süresi dolmuş siparişe ödeme geldi, iade ediliyor: ${order.code}`);
      await this.prisma.order.update({
        where: { id: order.id },
        data: { paymentStatus: 'PAID', paidAt: now, paymentId: result.paymentId },
      });
      await this.refund(order.id);
      return this.reload(order.id);
    }
    return current;
  }

  /**
   * Müşteri ödemeden vazgeçti ya da süre doldu: sipariş iptal, ödenmedi.
   * Önce sağlayıcıya sorulur (son anda ödenmişse normal ödenmiş sipariş olur).
   * true: ödenmeden kapatıldı.
   */
  async abandon(orderId: string): Promise<boolean> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { paymentStatus: true, paymentToken: true },
    });
    if (!order || order.paymentStatus !== 'AWAITING') return false;
    if (order.paymentToken) {
      try {
        const settled = await this.settle(order.paymentToken);
        if (settled && settled.paymentStatus !== 'AWAITING') return false;
      } catch (e) {
        // Sağlayıcıya ulaşılamıyorsa kapatma: zamanlayıcı sonra tekrar dener
        this.logger.warn(`Ödeme sonucu sorulamadı (${orderId}): ${String(e)}`);
        return false;
      }
    }
    const closed = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id: orderId, paymentStatus: 'AWAITING' },
        data: { paymentStatus: 'UNPAID', status: 'CANCELLED' },
      });
      if (count) await releaseOrder(tx, orderId);
      return count > 0;
    });
    if (closed) {
      const dto = await this.reload(orderId);
      this.gateway.emitStatusChanged(dto.id, dto.restaurant.id, dto.status);
    }
    return closed;
  }

  /**
   * Ödenmiş siparişin parasını iade eder (iptal/ret sonrası). Hata olursa
   * REFUND_FAILED işaretlenir; yönetim panelinden tekrar denenebilir.
   */
  async refund(orderId: string): Promise<OrderDto> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { paymentStatus: true, paymentId: true, total: true, status: true },
    });
    if (!order) throw new NotFoundException('Sipariş bulunamadı');
    if (
      order.paymentStatus !== 'PAID' &&
      order.paymentStatus !== 'REFUND_FAILED' &&
      order.paymentStatus !== 'REFUND_PENDING'
    )
      return this.reload(orderId);
    if (order.status !== 'CANCELLED' && order.status !== 'REJECTED')
      throw new BadRequestException('Yalnızca iptal edilen ya da reddedilen sipariş iade edilir');
    if (!order.paymentId) {
      await this.prisma.order.update({
        where: { id: orderId },
        data: { paymentStatus: 'REFUND_FAILED', paymentError: 'Ödeme numarası yok' },
      });
      this.gateway.emitRefundUpdated(orderId);
      return this.reload(orderId);
    }
    try {
      await this.provider.refund({
        paymentId: order.paymentId,
        amount: order.total,
        ip: SERVER_IP,
      });
      await this.prisma.order.update({
        where: { id: orderId },
        data: {
          paymentStatus: 'REFUNDED',
          refundedAt: new Date(),
          paymentError: null,
          refundChoiceUntil: null,
        },
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.logger.error(`İade başarısız (${orderId}): ${msg}`);
      await this.prisma.order.update({
        where: { id: orderId },
        data: { paymentStatus: 'REFUND_FAILED', paymentError: msg.slice(0, 300) },
      });
    }
    this.gateway.emitRefundUpdated(orderId);
    return this.reload(orderId);
  }

  /**
   * Restoran ödenmiş siparişi iptal etti/reddetti: müşteriye iadeyi kartına mı
   * ÜFF Cüzdan'a mı istediği sorulur. REFUND_CHOICE_HOURS içinde seçmezse
   * zamanlayıcı kartına iade eder.
   */
  async askRefundChoice(orderId: string): Promise<OrderDto> {
    const { count } = await this.prisma.order.updateMany({
      where: { id: orderId, paymentStatus: 'PAID', status: { in: ['CANCELLED', 'REJECTED'] } },
      data: {
        paymentStatus: 'REFUND_PENDING',
        refundChoiceUntil: new Date(Date.now() + REFUND_CHOICE_HOURS * 60 * 60_000),
      },
    });
    if (count) this.gateway.emitRefundUpdated(orderId);
    return this.reload(orderId);
  }

  /**
   * İadeyi karta değil ÜFF Cüzdan'a yapar: ödenen tutar kadar ÜFFpara
   * (1 ÜFFpara = POINT_VALUE_KURUS). Para ÜFF hesabında kalır, karta iade yapılmaz.
   */
  async refundToWallet(orderId: string, customerId: string): Promise<OrderDto> {
    const done = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        select: { total: true, customerId: true },
      });
      if (!order || order.customerId !== customerId) return false;
      const { count } = await tx.order.updateMany({
        where: {
          id: orderId,
          paymentStatus: { in: ['PAID', 'REFUND_PENDING'] },
          status: { in: ['CANCELLED', 'REJECTED'] },
        },
        data: {
          paymentStatus: 'WALLET_REFUNDED',
          refundedAt: new Date(),
          refundChoiceUntil: null,
          paymentError: null,
        },
      });
      if (!count) return false;
      const points = kurusToPoints(order.total);
      await tx.user.update({
        where: { id: customerId },
        data: { pointsBalance: { increment: points } },
      });
      await tx.pointTransaction.create({
        data: { userId: customerId, amount: points, reason: 'REFUND_TO_WALLET', orderId },
      });
      return true;
    });
    if (!done) {
      const current = await this.reload(orderId);
      if (current.paymentStatus === 'WALLET_REFUNDED' || current.paymentStatus === 'REFUNDED')
        return current;
      throw new BadRequestException('Bu siparişin iadesi cüzdana aktarılamadı');
    }
    this.logger.log(`İade cüzdana aktarıldı: sipariş ${orderId}`);
    this.gateway.emitRefundUpdated(orderId);
    return this.reload(orderId);
  }

  /** Her dakika: süresi dolan ödemeleri kapatır, iade tercihi yapılmayanları karta iade eder. */
  async tick() {
    if (this.running || !this.provider.configured) return;
    this.running = true;
    try {
      const pending = await this.prisma.order.findMany({
        where: { paymentStatus: 'REFUND_PENDING', refundChoiceUntil: { lt: new Date() } },
        select: { id: true },
        take: 20,
      });
      for (const o of pending) await this.refund(o.id);
      const cutoff = new Date(Date.now() - ONLINE_PAYMENT_TIMEOUT_MINUTES * 60_000);
      const stale = await this.prisma.order.findMany({
        where: { paymentStatus: 'AWAITING', createdAt: { lt: cutoff } },
        select: { id: true },
        take: 50,
      });
      for (const o of stale) await this.abandon(o.id);
    } catch (e) {
      this.logger.warn(`Ödeme zamanlayıcısı çalışmadı: ${String(e)}`);
    } finally {
      this.running = false;
    }
  }

  private async cancelAndRefund(orderId: string, paymentId: string | null) {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id: orderId, status: 'PENDING' },
        data: {
          status: 'CANCELLED',
          paymentStatus: 'PAID',
          paidAt: new Date(),
          paymentId,
          paymentError: 'Ödenen tutar siparişle tutmadı',
        },
      });
      if (count) await releaseOrder(tx, orderId);
    });
    await this.refund(orderId);
  }

  private async ownAwaiting(orderId: string, customerId: string): Promise<OrderRow> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: orderInclude,
    });
    if (!order || order.customerId !== customerId)
      throw new NotFoundException('Sipariş bulunamadı');
    if (order.paymentMethod !== 'ONLINE_CARD')
      throw new BadRequestException('Bu sipariş kapıda ödemeli');
    if (order.paymentStatus === 'PAID')
      throw new BadRequestException('Bu siparişin ödemesi zaten alındı');
    if (order.paymentStatus !== 'AWAITING' || order.status !== 'PENDING')
      throw new BadRequestException('Bu siparişin ödeme süresi doldu ya da sipariş iptal edildi');
    return order;
  }

  private async reload(id: string): Promise<OrderDto> {
    const order = await this.prisma.order.findUniqueOrThrow({
      where: { id },
      include: orderInclude,
    });
    return toDto(order);
  }
}
