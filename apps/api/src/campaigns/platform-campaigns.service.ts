import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  bestPlatformCampaign,
  isPlatformCampaignLive,
  normalizeCouponCode,
  platformCampaignAppliesTo,
  platformCashbackPoints,
  platformDiscount,
  type AdminPlatformCampaignDto,
  type PlatformCampaignDto,
  type PlatformCampaignInput,
} from '@uff/shared';
import { Prisma, type PlatformCampaign } from '../generated/prisma/client.js';
import { PushService } from '../platform/push.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Kampanya kullanımı sayılan siparişler: iptal/ret ve ödenmeden kapananlar hariç */
const COUNTED_ORDER = {
  status: { notIn: ['CANCELLED', 'REJECTED'] },
  paymentStatus: { not: 'UNPAID' },
} satisfies Prisma.OrderWhereInput;

/** Teslimde iade verilmeyen ödeme durumları */
const NO_CASHBACK_PAYMENT = new Set(['AWAITING', 'UNPAID', 'REFUNDED', 'REFUND_PENDING', 'WALLET_REFUNDED']);

export const COUPON_INVALID = 'Bu kupon kodu geçerli değil ya da süresi doldu';

export interface AppliedPlatformCampaign {
  campaign: PlatformCampaign;
  discount: number;
  cashback: number;
}

function toDto(c: PlatformCampaign, viaCode = false, showCode = false): PlatformCampaignDto {
  return {
    id: c.id,
    title: c.title,
    description: c.description,
    kind: c.kind,
    type: c.type,
    value: c.value,
    maxAmount: c.maxAmount,
    minOrderAmount: c.minOrderAmount,
    firstOrderOnly: c.firstOrderOnly,
    restaurantIds: c.restaurantIds,
    startsAt: c.startsAt?.toISOString() ?? null,
    endsAt: c.endsAt?.toISOString() ?? null,
    ...(viaCode ? { viaCode: true } : {}),
    ...(showCode && c.code && !c.hidden ? { code: c.code } : {}),
  };
}

const live = (c: PlatformCampaign, now: number) =>
  isPlatformCampaignLive(
    { active: c.active, startsAt: c.startsAt?.toISOString() ?? null, endsAt: c.endsAt?.toISOString() ?? null },
    now,
  );

/**
 * ÜFF kampanyaları (yönetim panelinden): sepet indirimi ya da teslimde
 * ÜFFpara iadesi. Maliyeti ÜFF karşılar; restoran kazancına indirim dahil
 * edilir (ÜFFpara ile ödemedeki gibi).
 */
@Injectable()
export class PlatformCampaignsService {
  private readonly logger = new Logger(PlatformCampaignsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
  ) {}

  // ---------- Yönetim paneli ----------

  async adminList(): Promise<AdminPlatformCampaignDto[]> {
    const [rows, usage] = await Promise.all([
      this.prisma.platformCampaign.findMany({ orderBy: { createdAt: 'desc' } }),
      this.prisma.order.groupBy({
        by: ['platformCampaignId'],
        where: { platformCampaignId: { not: null }, ...COUNTED_ORDER },
        _count: { _all: true },
        _sum: { platformDiscount: true, platformCashback: true },
      }),
    ]);
    const byId = new Map(usage.map((u) => [u.platformCampaignId, u]));
    return rows.map((c) => {
      const u = byId.get(c.id);
      return {
        ...toDto(c),
        code: c.code,
        hidden: c.hidden,
        perCustomerLimit: c.perCustomerLimit,
        active: c.active,
        createdAt: c.createdAt.toISOString(),
        usedCount: u?._count._all ?? 0,
        totalDiscount: u?._sum.platformDiscount ?? 0,
        totalCashbackPoints: u?._sum.platformCashback ?? 0,
      };
    });
  }

  private async data(input: PlatformCampaignInput) {
    const code = input.code ? normalizeCouponCode(input.code) : null;
    const ids = [...new Set(input.restaurantIds ?? [])];
    if (ids.length) {
      const found = await this.prisma.restaurant.count({ where: { id: { in: ids } } });
      if (found !== ids.length) throw new BadRequestException('Seçilen restoranlardan biri bulunamadı');
    }
    const startsAt = input.startsAt ? new Date(input.startsAt) : null;
    const endsAt = input.endsAt ? new Date(input.endsAt) : null;
    if (startsAt && endsAt && endsAt <= startsAt)
      throw new BadRequestException('Bitiş tarihi başlangıçtan sonra olmalı');
    return {
      title: input.title.trim(),
      description: input.description?.trim() || null,
      kind: input.kind,
      type: input.type,
      value: input.value,
      maxAmount: input.type === 'PERCENT' ? (input.maxAmount ?? null) : null,
      minOrderAmount: input.minOrderAmount ?? 0,
      code,
      hidden: code ? (input.hidden ?? false) : false,
      firstOrderOnly: input.firstOrderOnly ?? false,
      perCustomerLimit: input.perCustomerLimit === undefined ? 1 : input.perCustomerLimit,
      restaurantIds: ids,
      startsAt,
      endsAt,
      active: input.active ?? true,
    };
  }

  private codeClash(e: unknown): never {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
      throw new ConflictException('Bu kupon kodu başka bir kampanyada kullanılıyor');
    throw e;
  }

  async create(input: PlatformCampaignInput) {
    const data = await this.data(input);
    await this.prisma.platformCampaign.create({ data }).catch((e) => this.codeClash(e));
    return this.adminList();
  }

  async update(id: string, input: PlatformCampaignInput) {
    await this.mustExist(id);
    const data = await this.data(input);
    await this.prisma.platformCampaign.update({ where: { id }, data }).catch((e) => this.codeClash(e));
    return this.adminList();
  }

  async setActive(id: string, active: boolean) {
    await this.mustExist(id);
    await this.prisma.platformCampaign.update({ where: { id }, data: { active } });
    return this.adminList();
  }

  /** Kullanılmışsa silinmez (raporlar için), yalnızca durdurulur */
  async remove(id: string) {
    await this.mustExist(id);
    const used = await this.prisma.order.count({ where: { platformCampaignId: id } });
    if (used) {
      await this.prisma.platformCampaign.update({ where: { id }, data: { active: false } });
    } else {
      await this.prisma.platformCampaign.delete({ where: { id } });
    }
    return this.adminList();
  }

  private async mustExist(id: string) {
    const c = await this.prisma.platformCampaign.findUnique({ where: { id }, select: { id: true } });
    if (!c) throw new NotFoundException('Kampanya bulunamadı');
  }

  // ---------- Müşteri ----------

  /**
   * Müşterinin şu an yararlanabileceği kampanyalar: kodsuzlar ve herkese açık
   * kuponlar (kodu ile; gizli kuponlar hariç). Restoran verilirse ona uygunlar. customerId yoksa (misafir) ilk sipariş ve
   * kullanım sınırı siparişte kontrol edilir.
   */
  async listForCustomer(
    customerId: string | null,
    restaurantId?: string,
  ): Promise<PlatformCampaignDto[]> {
    if (customerId) {
      const u = await this.prisma.user.findUnique({ where: { id: customerId }, select: { campaignsBlocked: true } });
      if (u?.campaignsBlocked) return [];
    }
    const now = Date.now();
    const rows = (await this.liveRows(now)).filter(
      (c) => (!c.code || !c.hidden) && (!restaurantId || platformCampaignAppliesTo(c, restaurantId)),
    );
    if (!customerId) return rows.map((c) => toDto(c, false, true));
    const eligible = await this.eligibleFilter(customerId, rows);
    return eligible.map((c) => toDto(c, false, true));
  }

  /** Kupon kodunu doğrular; geçerliyse kampanyayı döner */
  async checkCoupon(
    customerId: string | null,
    code: string,
    restaurantId: string,
  ): Promise<PlatformCampaignDto> {
    const c = await this.byCode(code);
    if (!platformCampaignAppliesTo(c, restaurantId))
      throw new BadRequestException('Bu kupon bu restoranda geçerli değil');
    if (customerId) {
      const u = await this.prisma.user.findUnique({ where: { id: customerId }, select: { campaignsBlocked: true } });
      if (u?.campaignsBlocked) throw new BadRequestException(COUPON_INVALID);
      await this.assertEligible(customerId, c);
    }
    return toDto(c, true, true);
  }

  private async byCode(code: string) {
    const normalized = normalizeCouponCode(code);
    const c = normalized
      ? await this.prisma.platformCampaign.findUnique({ where: { code: normalized } })
      : null;
    if (!c || !live(c, Date.now())) throw new BadRequestException(COUPON_INVALID);
    return c;
  }

  private liveRows(now: number) {
    return this.prisma.platformCampaign
      .findMany({
        where: {
          active: true,
          OR: [{ endsAt: null }, { endsAt: { gt: new Date(now) } }],
        },
        orderBy: { createdAt: 'desc' },
      })
      .then((rows) => rows.filter((c) => live(c, now)));
  }

  private async hasPreviousOrder(customerId: string) {
    const n = await this.prisma.order.count({ where: { customerId, ...COUNTED_ORDER } });
    return n > 0;
  }

  private async usedBy(customerId: string, campaignIds: string[]) {
    if (!campaignIds.length) return new Map<string, number>();
    const rows = await this.prisma.order.groupBy({
      by: ['platformCampaignId'],
      where: { customerId, platformCampaignId: { in: campaignIds }, ...COUNTED_ORDER },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.platformCampaignId!, r._count._all]));
  }

  private async eligibleFilter(customerId: string, rows: PlatformCampaign[]) {
    if (!rows.length) return rows;
    const [previous, used] = await Promise.all([
      rows.some((c) => c.firstOrderOnly) ? this.hasPreviousOrder(customerId) : false,
      this.usedBy(customerId, rows.filter((c) => c.perCustomerLimit != null).map((c) => c.id)),
    ]);
    return rows.filter(
      (c) =>
        !(c.firstOrderOnly && previous) &&
        !(c.perCustomerLimit != null && (used.get(c.id) ?? 0) >= c.perCustomerLimit),
    );
  }

  private async assertEligible(customerId: string, c: PlatformCampaign) {
    if (c.firstOrderOnly && (await this.hasPreviousOrder(customerId)))
      throw new BadRequestException(`"${c.title}" yalnızca ilk siparişte geçerli`);
    if (c.perCustomerLimit != null) {
      const used = (await this.usedBy(customerId, [c.id])).get(c.id) ?? 0;
      if (used >= c.perCustomerLimit)
        throw new BadRequestException(
          c.perCustomerLimit === 1
            ? `"${c.title}" kampanyasından daha önce yararlandın`
            : `"${c.title}" kampanyasını en fazla ${c.perCustomerLimit} kez kullanabilirsin`,
        );
    }
  }

  /**
   * Siparişe uygulanacak ÜFF kampanyası. base: restoran kampanyası düşülmüş
   * sepet tutarı. Seçim: kupon kodu > seçilen kampanya > (undefined) en
   * faydalı kodsuz kampanya; null: kampanyasız.
   */
  async resolveForOrder(opts: {
    customerId: string;
    restaurantId: string;
    base: number;
    platformCampaignId?: string | null;
    couponCode?: string;
  }): Promise<AppliedPlatformCampaign | null> {
    const { customerId, restaurantId, base } = opts;
    const apply = (c: PlatformCampaign): AppliedPlatformCampaign => ({
      campaign: c,
      discount: platformDiscount(c, base),
      cashback: platformCashbackPoints(c, base),
    });
    const notMet = (c: PlatformCampaign) =>
      new BadRequestException(`"${c.title}" kampanyasının koşulu sağlanmıyor, sepetini kontrol et`);

    if (opts.couponCode) {
      const c = await this.byCode(opts.couponCode);
      if (!platformCampaignAppliesTo(c, restaurantId))
        throw new BadRequestException('Bu kupon bu restoranda geçerli değil');
      await this.assertEligible(customerId, c);
      const a = apply(c);
      if (!a.discount && !a.cashback) throw notMet(c);
      return a;
    }
    if (opts.platformCampaignId === null) return null;
    const now = Date.now();
    if (opts.platformCampaignId) {
      const c = await this.prisma.platformCampaign.findUnique({ where: { id: opts.platformCampaignId } });
      if (!c || c.code || !live(c, now) || !platformCampaignAppliesTo(c, restaurantId))
        throw new BadRequestException('Seçtiğin ÜFF kampanyası artık geçerli değil, sepetini yenile');
      await this.assertEligible(customerId, c);
      const a = apply(c);
      if (!a.discount && !a.cashback) throw notMet(c);
      return a;
    }
    const rows = (await this.liveRows(now)).filter(
      (c) => !c.code && platformCampaignAppliesTo(c, restaurantId),
    );
    const eligible = await this.eligibleFilter(customerId, rows);
    const best = bestPlatformCampaign(
      eligible.map((c) => ({ ...toDto(c), row: c })),
      base,
    );
    return best ? apply(best.campaign.row) : null;
  }

  // ---------- Teslim ----------

  /** Teslim edilen siparişin ÜFFpara iadesini (bir kez) cüzdana ekler */
  async cashbackIfEligible(orderId: string): Promise<boolean> {
    try {
      return await this.cashback(orderId);
    } catch (e) {
      this.logger.warn(`ÜFFpara iadesi verilemedi (${orderId}): ${String(e)}`);
      return false;
    }
  }

  private async cashback(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        status: true,
        paymentStatus: true,
        customerId: true,
        platformCashback: true,
        platformCashbackAt: true,
        platformCampaignTitle: true,
      },
    });
    if (
      !order ||
      order.status !== 'DELIVERED' ||
      order.platformCashback <= 0 ||
      order.platformCashbackAt ||
      NO_CASHBACK_PAYMENT.has(order.paymentStatus)
    )
      return false;
    const granted = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id: orderId, platformCashbackAt: null },
        data: { platformCashbackAt: new Date() },
      });
      if (!count) return false;
      await tx.user.update({
        where: { id: order.customerId },
        data: { pointsBalance: { increment: order.platformCashback } },
      });
      await tx.pointTransaction.create({
        data: {
          userId: order.customerId,
          amount: order.platformCashback,
          reason: 'CAMPAIGN_CASHBACK',
          orderId,
        },
      });
      return true;
    });
    if (granted)
      this.push.fire(
        this.push.toUsers([order.customerId], {
          title: `👛 ${order.platformCashback} ÜFFpara cüzdanında`,
          body: `${order.platformCampaignTitle ?? 'ÜFF kampanyası'}: ${order.platformCashback} ÜFFpara iaden cüzdanına eklendi.`,
          data: { type: 'wallet' },
        }),
      );
    return granted;
  }
}
