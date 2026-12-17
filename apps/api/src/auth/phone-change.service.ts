import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  RESET_CODE_TTL_MINUTES,
  type CustomerDto,
  type CustomerPhoneChangeRequest,
  type CustomerPhoneChangeResponse,
  type CustomerPhoneVerifyRequest,
} from '@uff/shared';
import { createHash, randomInt } from 'node:crypto';
import { wasDeletedBefore } from '../account/deleted-identity.js';
import { Prisma } from '../generated/prisma/client.js';
import { SmsService } from '../platform/sms.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';
import { verifyPassword } from './password.js';

const MAX_REQUESTS_PER_HOUR = 3;
const MAX_ATTEMPTS = 5;

const PHONE_TAKEN = 'Bu numara başka bir hesapta kayıtlı';

const hashCode = (id: string, code: string) =>
  createHash('sha256').update(`phone:${id}:${code}`).digest('hex');

/** Teslim edilmemiş siparişler: kurye ve restoran yeni numarayı arasın */
const ACTIVE_ORDER = ['PENDING', 'ACCEPTED', 'PREPARING', 'ON_THE_WAY'] as const;

/**
 * Müşteri telefon numarası değişikliği (Hesabım > Telefon değişikliği).
 * - Her zaman mevcut şifre istenir.
 * - SMS (Netgsm) ayarlıysa yeni numaraya 6 haneli kod gider; kod doğrulanınca
 *   numara değişir. SMS ayarlı değilse şifre yeterlidir.
 * - Yeni numara başka bir hesapta kayıtlıysa reddedilir. Yalnızca o numarayla
 *   şifresiz (misafir) sipariş verilmişse ve numara SMS ile doğrulandıysa, o
 *   siparişler bu hesaba taşınır.
 */
@Injectable()
export class PhoneChangeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsService,
    private readonly auth: AuthService,
  ) {}

  async start(
    userId: string,
    input: CustomerPhoneChangeRequest,
  ): Promise<CustomerPhoneChangeResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { phone: true, passwordHash: true },
    });
    if (
      !user?.passwordHash ||
      !(await verifyPassword(input.password, user.passwordHash))
    )
      throw new BadRequestException('Şifre hatalı');
    if (input.phone === user.phone)
      throw new BadRequestException('Bu zaten kayıtlı numaran');
    await this.assertPhoneFree(userId, input.phone, this.sms.configured);

    if (!this.sms.configured) {
      const customer = await this.apply(userId, input.phone, false);
      return {
        status: 'CHANGED',
        phone: input.phone,
        message: 'Telefon numaran güncellendi. Bundan sonra bu numarayla giriş yapacaksın.',
        customer,
      };
    }

    const recent = await this.prisma.phoneChange.count({
      where: { userId, createdAt: { gte: new Date(Date.now() - 60 * 60_000) } },
    });
    if (recent >= MAX_REQUESTS_PER_HOUR)
      throw new HttpException(
        'Çok fazla kod istedin. Bir saat sonra tekrar dene.',
        HttpStatus.TOO_MANY_REQUESTS,
      );

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    // Önceki kodlar geçersiz olur
    await this.prisma.phoneChange.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    });
    const row = await this.prisma.phoneChange.create({
      data: {
        userId,
        phone: input.phone,
        codeHash: 'pending',
        expiresAt: new Date(Date.now() + RESET_CODE_TTL_MINUTES * 60_000),
      },
      select: { id: true },
    });
    await this.prisma.phoneChange.update({
      where: { id: row.id },
      data: { codeHash: hashCode(row.id, code) },
    });
    const sent = await this.sms.sendOtp(
      input.phone,
      `ÜFF telefon doğrulama kodun: ${code}. ${RESET_CODE_TTL_MINUTES} dakika geçerli. Kodu kimseyle paylaşma.`,
    );
    if (!sent) {
      await this.prisma.phoneChange.update({
        where: { id: row.id },
        data: { usedAt: new Date() },
      });
      throw new ServiceUnavailableException(
        'Doğrulama SMS\'i şu an gönderilemedi. Biraz sonra tekrar dene.',
      );
    }
    return {
      status: 'CODE_SENT',
      phone: input.phone,
      message: `${input.phone} numarasına 6 haneli bir kod gönderdik.`,
      expiresInMinutes: RESET_CODE_TTL_MINUTES,
    };
  }

  async verify(
    userId: string,
    input: CustomerPhoneVerifyRequest,
  ): Promise<CustomerPhoneChangeResponse> {
    const invalid = new BadRequestException('Kod hatalı ya da süresi dolmuş');
    const row = await this.prisma.phoneChange.findFirst({
      where: {
        userId,
        phone: input.phone,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!row || row.attempts >= MAX_ATTEMPTS) throw invalid;
    if (hashCode(row.id, input.code) !== row.codeHash) {
      await this.prisma.phoneChange.update({
        where: { id: row.id },
        data: { attempts: { increment: 1 } },
      });
      throw invalid;
    }
    await this.prisma.phoneChange.update({
      where: { id: row.id },
      data: { usedAt: new Date() },
    });
    const customer = await this.apply(userId, input.phone, true);
    return {
      status: 'CHANGED',
      phone: input.phone,
      message: 'Telefon numaran doğrulandı ve güncellendi.',
      customer,
    };
  }

  /**
   * Numara boşta mı? Şifreli hesap ya da restoran hesabı varsa hayır.
   * Misafir (şifresiz) kaydı yalnızca numara SMS ile doğrulanacaksa devralınır.
   */
  private async assertPhoneFree(userId: string, phone: string, verified: boolean) {
    const other = await this.prisma.user.findUnique({
      where: { phone },
      select: { id: true, passwordHash: true, restaurantId: true },
    });
    if (!other || other.id === userId) return null;
    if (other.passwordHash || other.restaurantId || !verified)
      throw new ConflictException(PHONE_TAKEN);
    return other.id;
  }

  private async apply(
    userId: string,
    phone: string,
    verified: boolean,
  ): Promise<CustomerDto> {
    const guestId = await this.assertPhoneFree(userId, phone, verified);
    try {
      await this.prisma.$transaction(async (tx) => {
        if (guestId) {
          // Misafir siparişleri ve engel kayıtları bu hesaba geçer, misafir kaydı silinir
          await tx.order.updateMany({
            where: { customerId: guestId },
            data: { customerId: userId },
          });
          const blocks = await tx.customerBlock.findMany({ where: { customerId: guestId } });
          if (blocks.length)
            await tx.customerBlock.createMany({
              data: blocks.map(({ id: _id, customerId: _c, ...b }) => ({
                ...b,
                customerId: userId,
              })),
              skipDuplicates: true,
            });
          await tx.user.delete({ where: { id: guestId } });
        }
        const returning = await wasDeletedBefore(tx, { phone });
        await tx.user.update({
          where: { id: userId },
          data: { phone, ...(returning ? { campaignsBlocked: true } : {}) },
        });
        await tx.order.updateMany({
          where: { customerId: userId, status: { in: [...ACTIVE_ORDER] } },
          data: { customerPhone: phone },
        });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new ConflictException(PHONE_TAKEN);
      throw e;
    }
    return this.auth.customer(userId);
  }
}
