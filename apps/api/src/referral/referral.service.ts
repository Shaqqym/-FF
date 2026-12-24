import { randomInt } from 'node:crypto';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import {
  POINTS_NAME,
  REFERRAL_CODE_ALPHABET,
  REFERRAL_CODE_LENGTH,
  REFERRAL_MIN_ORDER_KURUS,
  REFERRAL_REWARD_POINTS,
  isReferralCodeFormat,
  maskName,
  normalizeReferralCode,
  type AdminCustomerReferral,
  type AdminReferralList,
  type ReferralSummaryDto,
} from '@uff/shared';
import { Prisma } from '../generated/prisma/client.js';
import { PushService } from '../platform/push.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

export function newReferralCode(): string {
  let code = '';
  for (let i = 0; i < REFERRAL_CODE_LENGTH; i++)
    code += REFERRAL_CODE_ALPHABET[randomInt(REFERRAL_CODE_ALPHABET.length)];
  return code;
}

/** Ödüle sayılmayan ödeme durumları (iade edilmiş / ödenmemiş siparişler) */
const NOT_ELIGIBLE_PAYMENT = new Set([
  'AWAITING',
  'UNPAID',
  'REFUNDED',
  'REFUND_FAILED',
  'REFUND_PENDING',
  'WALLET_REFUNDED',
]);

/**
 * Arkadaşını davet et: referans kodları ve davet ödülü.
 * Kurallar: packages/shared/src/referral.ts
 */
@Injectable()
export class ReferralService {
  private readonly logger = new Logger(ReferralService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
  ) {}

  /** Müşterinin kodu; yoksa üretir (çakışırsa yeniden dener). */
  async ensureCode(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { referralCode: true },
    });
    if (user?.referralCode) return user.referralCode;
    for (let i = 0; i < 8; i++) {
      try {
        const { count } = await this.prisma.user.updateMany({
          where: { id: userId, referralCode: null },
          data: { referralCode: newReferralCode() },
        });
        if (count === 0) break; // aynı anda başka istek üretti
        break;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') continue;
        throw e;
      }
    }
    const after = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { referralCode: true },
    });
    if (!after?.referralCode) throw new Error('Referans kodu üretilemedi');
    return after.referralCode;
  }

  async summary(userId: string): Promise<ReferralSummaryDto> {
    const code = await this.ensureCode(userId);
    const [invited, earned] = await Promise.all([
      this.prisma.user.findMany({
        where: { referredById: userId },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: { name: true, createdAt: true, referralRewardedAt: true },
      }),
      this.prisma.pointTransaction.aggregate({
        where: { userId, reason: 'REFERRAL_REWARD' },
        _sum: { amount: true },
      }),
    ]);
    const invitedCount = await this.prisma.user.count({ where: { referredById: userId } });
    const rewardedCount = await this.prisma.user.count({
      where: { referredById: userId, referralRewardedAt: { not: null } },
    });
    return {
      code,
      rewardPoints: REFERRAL_REWARD_POINTS,
      minOrderAmount: REFERRAL_MIN_ORDER_KURUS,
      invitedCount,
      rewardedCount,
      earnedPoints: earned._sum.amount ?? 0,
      invited: invited.map((u) => ({
        name: maskName(u.name),
        joinedAt: u.createdAt.toISOString(),
        rewarded: !!u.referralRewardedAt,
      })),
    };
  }

  /**
   * Kayıtta girilen kodu doğrular, davet edenin id'sini döner.
   * Boş kod: null. Geçersiz / kullanılamaz kod: 400.
   * existingUserId: aynı numarayla daha önce misafir siparişi verilmiş kayıt.
   */
  async resolveForSignup(
    rawCode: string | null | undefined,
    opts: { existingUserId?: string; returning: boolean },
  ): Promise<string | null> {
    const code = normalizeReferralCode(rawCode);
    if (!code) return null;
    if (!isReferralCodeFormat(code))
      throw new BadRequestException('Davet kodu geçersiz. Kodu kontrol edip yeniden yaz ya da boş bırak.');
    const referrer = await this.prisma.user.findUnique({
      where: { referralCode: code },
      select: { id: true, deletedAt: true, passwordHash: true },
    });
    if (!referrer || referrer.deletedAt || !referrer.passwordHash)
      throw new BadRequestException('Bu davet kodu bulunamadı. Kodu kontrol edip yeniden yaz ya da boş bırak.');
    if (referrer.id === opts.existingUserId)
      throw new BadRequestException('Kendi davet kodunu kullanamazsın.');
    // Daha önce silinmiş hesabın numarası / e-postası: davetle yeniden üyelik sayılmaz
    if (opts.returning)
      throw new BadRequestException(
        'Bu telefon ya da e-posta daha önce bir ÜFF hesabında kullanıldığı için davet kodu geçerli değil. Kodu boş bırakıp kayıt olabilirsin.',
      );
    // Misafir olarak daha önce sipariş teslim almış: yeni müşteri sayılmaz
    if (opts.existingUserId) {
      const delivered = await this.prisma.order.count({
        where: { customerId: opts.existingUserId, status: 'DELIVERED' },
      });
      if (delivered > 0)
        throw new BadRequestException(
          'Bu numarayla daha önce sipariş verildiği için davet kodu kullanılamaz. Kodu boş bırakıp kayıt olabilirsin.',
        );
    }
    return referrer.id;
  }

  /**
   * Sipariş teslim edildikten sonra çağrılır. Siparişin sahibi davetle
   * geldiyse, ödül henüz verilmediyse ve sepet tutarı yeterliyse davet edene
   * bir kez REFERRAL_REWARD_POINTS ÜFFpara yazar. Hata siparişi etkilemez.
   */
  async rewardIfEligible(orderId: string): Promise<boolean> {
    try {
      return await this.reward(orderId);
    } catch (e) {
      this.logger.warn(`Davet ödülü verilemedi (${orderId}): ${String(e)}`);
      return false;
    }
  }

  private async reward(orderId: string): Promise<boolean> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        status: true,
        subtotal: true,
        paymentStatus: true,
        customer: {
          select: {
            id: true,
            name: true,
            referredById: true,
            referralRewardedAt: true,
            referredBy: { select: { deletedAt: true } },
          },
        },
      },
    });
    const c = order?.customer;
    if (
      !order ||
      order.status !== 'DELIVERED' ||
      order.subtotal < REFERRAL_MIN_ORDER_KURUS ||
      NOT_ELIGIBLE_PAYMENT.has(order.paymentStatus) ||
      !c?.referredById ||
      c.referralRewardedAt ||
      c.referredBy?.deletedAt
    )
      return false;
    const referrerId = c.referredById;

    const granted = await this.prisma.$transaction(async (tx) => {
      // Aynı anda iki teslim gelirse yalnızca biri geçer (bir kez)
      const { count } = await tx.user.updateMany({
        where: { id: c.id, referredById: referrerId, referralRewardedAt: null },
        data: { referralRewardedAt: new Date(), referralRewardOrderId: order.id },
      });
      if (!count) return false;
      await tx.user.update({
        where: { id: referrerId },
        data: { pointsBalance: { increment: REFERRAL_REWARD_POINTS } },
      });
      await tx.pointTransaction.create({
        data: {
          userId: referrerId,
          amount: REFERRAL_REWARD_POINTS,
          reason: 'REFERRAL_REWARD',
          orderId: order.id,
        },
      });
      return true;
    });
    if (granted)
      this.push.fire(
        this.push.toUsers([referrerId], {
          title: `🎉 ${REFERRAL_REWARD_POINTS} ${POINTS_NAME} kazandın!`,
          body: `Davet ettiğin ${maskName(c.name)} ilk siparişini aldı. ${REFERRAL_REWARD_POINTS} ${POINTS_NAME} puanlarına eklendi.`,
          data: { type: 'wallet' },
        }),
      );
    return granted;
  }

  // ---- Admin ----

  async adminForCustomer(userId: string): Promise<AdminCustomerReferral> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        referralCode: true,
        referralRewardedAt: true,
        referralRewardOrderId: true,
        referredBy: { select: { id: true, name: true, phone: true } },
        referrals: {
          orderBy: { createdAt: 'desc' },
          take: 200,
          select: { id: true, name: true, phone: true, createdAt: true, referralRewardedAt: true },
        },
      },
    });
    return {
      code: user?.referralCode ?? null,
      referredBy: user?.referredBy ?? null,
      rewardedAt: user?.referralRewardedAt?.toISOString() ?? null,
      rewardOrderId: user?.referralRewardOrderId ?? null,
      invited: (user?.referrals ?? []).map((r) => ({
        id: r.id,
        name: r.name,
        phone: r.phone,
        joinedAt: r.createdAt.toISOString(),
        rewardedAt: r.referralRewardedAt?.toISOString() ?? null,
      })),
    };
  }

  async adminList(): Promise<AdminReferralList> {
    const [rows, totalInvited, totalRewarded, points] = await Promise.all([
      this.prisma.user.findMany({
        where: { referredById: { not: null } },
        orderBy: { createdAt: 'desc' },
        take: 500,
        select: {
          id: true,
          name: true,
          phone: true,
          createdAt: true,
          referralRewardedAt: true,
          referralRewardOrderId: true,
          referredBy: { select: { id: true, name: true, phone: true, referralCode: true } },
        },
      }),
      this.prisma.user.count({ where: { referredById: { not: null } } }),
      this.prisma.user.count({ where: { referralRewardedAt: { not: null } } }),
      this.prisma.pointTransaction.aggregate({
        where: { reason: 'REFERRAL_REWARD' },
        _sum: { amount: true },
      }),
    ]);
    return {
      totalInvited,
      totalRewarded,
      totalPointsGiven: points._sum.amount ?? 0,
      rows: rows
        .filter((r) => r.referredBy)
        .map((r) => ({
          referrer: {
            id: r.referredBy!.id,
            name: r.referredBy!.name,
            phone: r.referredBy!.phone,
            code: r.referredBy!.referralCode,
          },
          invited: { id: r.id, name: r.name, phone: r.phone },
          joinedAt: r.createdAt.toISOString(),
          rewardedAt: r.referralRewardedAt?.toISOString() ?? null,
          rewardOrderId: r.referralRewardOrderId,
        })),
    };
  }
}
