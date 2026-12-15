import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  normalizeTrPhone,
  RESET_CODE_TTL_MINUTES,
  type AdminPasswordResetDto,
  type ForgotPasswordRequest,
  type ForgotPasswordResponse,
  type ResetPasswordRequest,
} from '@uff/shared';
import { createHash, randomInt } from 'node:crypto';
import { hashPassword } from '../auth/password.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SmsService } from './sms.service.js';

const MAX_REQUESTS_PER_HOUR = 3;
const MAX_ATTEMPTS = 5;

const hashCode = (id: string, code: string) =>
  createHash('sha256').update(`${id}:${code}`).digest('hex');

/**
 * Şifremi unuttum: 6 haneli kod üretilir, 15 dk geçerlidir.
 * - SMS ayarlıysa (Netgsm) kod telefona gider.
 * - Değilse kod yönetim panelinde "Şifre sıfırlama talepleri"nde görünür;
 *   ÜFF ekibi müşteriyi kayıtlı numarasından arayıp kodu söyler.
 * Hesabın olup olmadığı dışarıya söylenmez.
 */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsService,
  ) {}

  private async findUser(login: string, account: 'customer' | 'restaurant') {
    const phone = normalizeTrPhone(login);
    if (account === 'customer') {
      if (!phone) throw new BadRequestException('Cep telefonu 05XX XXX XX XX biçiminde olmalı');
      return this.prisma.user.findFirst({
        where: { phone, passwordHash: { not: null }, restaurantId: null },
        select: { id: true, phone: true },
      });
    }
    return this.prisma.user.findFirst({
      where: {
        ...(phone ? { phone } : { email: login.trim().toLowerCase() }),
        restaurantId: { not: null },
        passwordHash: { not: null },
      },
      select: { id: true, phone: true },
    });
  }

  async forgot(input: ForgotPasswordRequest): Promise<ForgotPasswordResponse> {
    const channel = this.sms.configured ? 'SMS' : 'SUPPORT';
    const response: ForgotPasswordResponse = {
      ok: true,
      channel,
      expiresInMinutes: RESET_CODE_TTL_MINUTES,
      message:
        channel === 'SMS'
          ? 'Kayıtlı bir hesap varsa telefonuna 6 haneli kod gönderdik.'
          : 'Talebini aldık. Kayıtlı bir hesap varsa ÜFF ekibi seni kayıtlı numarandan arayıp 6 haneli kodu söyleyecek.',
    };
    const user = await this.findUser(input.login, input.account);
    if (!user) return response;

    const recent = await this.prisma.passwordReset.count({
      where: { userId: user.id, createdAt: { gte: new Date(Date.now() - 60 * 60_000) } },
    });
    if (recent >= MAX_REQUESTS_PER_HOUR)
      throw new HttpException(
        'Çok fazla deneme yaptın. Bir saat sonra tekrar dene.',
        HttpStatus.TOO_MANY_REQUESTS,
      );

    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    // Önceki kodlar geçersiz olur
    await this.prisma.passwordReset.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    const row = await this.prisma.passwordReset.create({
      data: {
        userId: user.id,
        account: input.account,
        codeHash: 'pending',
        channel,
        supportCode: channel === 'SUPPORT' ? code : null,
        expiresAt: new Date(Date.now() + RESET_CODE_TTL_MINUTES * 60_000),
      },
      select: { id: true },
    });
    await this.prisma.passwordReset.update({
      where: { id: row.id },
      data: { codeHash: hashCode(row.id, code) },
    });
    if (channel === 'SMS') {
      const sent = await this.sms.sendOtp(
        user.phone,
        `ÜFF şifre sıfırlama kodun: ${code}. ${RESET_CODE_TTL_MINUTES} dakika geçerli. Kodu kimseyle paylaşma.`,
      );
      if (!sent) {
        // SMS gitmezse talep yönetim paneline düşer
        await this.prisma.passwordReset.update({
          where: { id: row.id },
          data: { channel: 'SUPPORT', supportCode: code },
        });
        return {
          ...response,
          channel: 'SUPPORT',
          message:
            'SMS şu an gönderilemedi. ÜFF ekibi seni kayıtlı numarandan arayıp 6 haneli kodu söyleyecek.',
        };
      }
    } else {
      this.logger.log(`Şifre sıfırlama talebi (yönetim panelinde): ${user.phone}`);
    }
    return response;
  }

  async reset(input: ResetPasswordRequest): Promise<{ ok: true }> {
    const invalid = new BadRequestException('Kod hatalı ya da süresi dolmuş');
    const user = await this.findUser(input.login, input.account);
    if (!user) throw invalid;
    const row = await this.prisma.passwordReset.findFirst({
      where: { userId: user.id, usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!row || row.attempts >= MAX_ATTEMPTS) throw invalid;
    if (hashCode(row.id, input.code) !== row.codeHash) {
      await this.prisma.passwordReset.update({
        where: { id: row.id },
        data: { attempts: { increment: 1 } },
      });
      throw invalid;
    }
    const passwordHash = await hashPassword(input.newPassword);
    await this.prisma.$transaction([
      this.prisma.passwordReset.update({
        where: { id: row.id },
        data: { usedAt: new Date(), supportCode: null },
      }),
      this.prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
      // Bütün cihazlardaki eski oturumlar kapanır
      this.prisma.authSession.deleteMany({ where: { userId: user.id } }),
    ]);
    return { ok: true };
  }

  /** Yönetim paneli: SMS'siz bekleyen talepler */
  async pending(): Promise<AdminPasswordResetDto[]> {
    const rows = await this.prisma.passwordReset.findMany({
      where: { channel: 'SUPPORT', usedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        user: { select: { name: true, phone: true, restaurant: { select: { name: true } } } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      account: r.account === 'restaurant' ? 'restaurant' : 'customer',
      name: r.user.name,
      phone: r.user.phone,
      restaurantName: r.user.restaurant?.name ?? null,
      code: r.supportCode,
      createdAt: r.createdAt.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
    }));
  }
}
