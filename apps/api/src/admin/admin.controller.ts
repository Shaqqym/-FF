import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Ip,
  Param,
  Post,
  Query,
  ServiceUnavailableException,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  isDateKey,
  type PlatformSettingsInput,
  type SupportStatus,
  trDateKey,
  type AdminCustomerSort,
  type AdminLoginResponse,
  type ReportPeriod,
} from '@uff/shared';
import { z } from 'zod';
import { AdminAuthGuard, ADMIN_DISABLED_MESSAGE } from './admin-auth.guard.js';
import {
  adminPassword,
  LoginLimiter,
  passwordMatches,
  signAdminToken,
} from './admin-token.js';
import { AdminCustomersService } from './admin-customers.service.js';
import { ReferralService } from '../referral/referral.service.js';
import { AdminService } from './admin.service.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { CustomerPlatformService } from '../platform/customer-platform.service.js';
import { PasswordResetService } from '../platform/password-reset.service.js';
import { settingsSchema, supportReplySchema } from '../platform/schemas.js';
import { SettingsService } from '../platform/settings.service.js';

const parsePeriod = (p?: string): ReportPeriod =>
  p === 'week' || p === 'month' ? p : 'day';
const parseDate = (d?: string) => (isDateKey(d) ? d : trDateKey());
const parseSort = (s?: string): AdminCustomerSort =>
  s === 'spent' || s === 'orders' || s === 'newest' ? s : 'recent';

/** Askıya alma sebebi: isteğe bağlı, en fazla 300 karakter */
function parseReason(body: unknown): string | null {
  const r = (body as { reason?: unknown } | null)?.reason;
  if (r == null || r === '') return null;
  if (typeof r !== 'string')
    throw new BadRequestException('Sebep metin olmalı');
  const text = r.trim();
  if (text.length > 300)
    throw new BadRequestException('Sebep en fazla 300 karakter olabilir');
  return text || null;
}

const commissionSchema = z.object({
  percent: z
    .number({ error: 'Komisyon oranı sayı olmalı' })
    .min(0, 'Komisyon oranı 0 ile 50 arasında olmalı')
    .max(50, 'Komisyon oranı 0 ile 50 arasında olmalı')
    .refine(
      (n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6,
      'Komisyon oranında en fazla 2 ondalık basamak olabilir',
    ),
});

const busySchema = z.object({
  minutes: z
    .number({ error: 'Yoğunluk süresi sayı olmalı' })
    .int()
    .min(0)
    .max(90, 'Yoğunlukta en fazla 90 dakika eklenebilir'),
});

const openSchema = z.object({
  isOpen: z.boolean({ error: 'isOpen true veya false olmalı' }),
});

/** ÜFF yönetim paneli uçları (/api/admin/...). */
@Controller('admin')
export class AdminController {
  private readonly limiter = new LoginLimiter();

  constructor(
    private readonly admin: AdminService,
    private readonly customers: AdminCustomersService,
    private readonly settings: SettingsService,
    private readonly platform: CustomerPlatformService,
    private readonly resets: PasswordResetService,
    private readonly referral: ReferralService,
  ) {}

  @Post('login')
  @HttpCode(200)
  login(
    @Body() body: { password?: unknown },
    @Ip() ip: string,
  ): AdminLoginResponse {
    const password = adminPassword();
    if (!password)
      throw new ServiceUnavailableException(ADMIN_DISABLED_MESSAGE);
    const wait = this.limiter.blockedMinutes(ip);
    if (wait)
      throw new HttpException(
        `Çok fazla hatalı deneme. ${wait} dakika sonra tekrar deneyin.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    const input = typeof body?.password === 'string' ? body.password : '';
    if (!passwordMatches(input, password)) {
      this.limiter.fail(ip);
      throw new UnauthorizedException('Şifre yanlış');
    }
    this.limiter.reset(ip);
    const { token, expiresAt } = signAdminToken(password);
    return { token, expiresAt: expiresAt.toISOString() };
  }

  @Get('me')
  @UseGuards(AdminAuthGuard)
  me() {
    return { ok: true };
  }

  @Get('overview')
  @UseGuards(AdminAuthGuard)
  overview(@Query('period') period?: string, @Query('date') date?: string) {
    return this.admin.overview(parsePeriod(period), parseDate(date));
  }

  @Get('restaurants/:id')
  @UseGuards(AdminAuthGuard)
  restaurant(
    @Param('id') id: string,
    @Query('period') period?: string,
    @Query('date') date?: string,
  ) {
    return this.admin.restaurant(id, parsePeriod(period), parseDate(date));
  }

  /** Restoranı kapatır (askıya alır): müşteriler göremez, sipariş alamaz. */
  @Post('restaurants/:id/suspend')
  @HttpCode(200)
  @UseGuards(AdminAuthGuard)
  suspend(@Param('id') id: string, @Body() body: unknown) {
    return this.admin.suspend(id, parseReason(body));
  }

  /** Askıyı kaldırır. */
  @Post('restaurants/:id/unsuspend')
  @HttpCode(200)
  @UseGuards(AdminAuthGuard)
  unsuspend(@Param('id') id: string) {
    return this.admin.unsuspend(id);
  }

  /** Komisyon oranı (yüzde). Gövde: { percent: 8.5 } — yeni siparişlere uygulanır */
  @Post('restaurants/:id/commission')
  @HttpCode(200)
  @UseGuards(AdminAuthGuard)
  setCommission(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(commissionSchema)) body: { percent: number },
  ) {
    return this.admin.setCommission(id, body.percent);
  }

  /** Yoğun mod. Gövde: { minutes: 0 | 10 | 15 | ... } (0: kapalı) */
  @Post('restaurants/:id/busy')
  @HttpCode(200)
  @UseGuards(AdminAuthGuard)
  setBusy(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(busySchema)) body: { minutes: number },
  ) {
    return this.admin.setBusy(id, body.minutes);
  }

  /** Siparişe aç/kapat. Gövde: { isOpen: boolean } */
  @Post('restaurants/:id/open')
  @HttpCode(200)
  @UseGuards(AdminAuthGuard)
  setOpen(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(openSchema)) body: { isOpen: boolean },
  ) {
    return this.admin.setOpen(id, body.isOpen);
  }

  /** Restoranı siler (soft delete). Gövde: { confirmName: "<restoran adı>" } */
  @Delete('restaurants/:id')
  @UseGuards(AdminAuthGuard)
  remove(@Param('id') id: string, @Body() body: { confirmName?: unknown }) {
    const name = typeof body?.confirmName === 'string' ? body.confirmName : '';
    return this.admin.remove(id, name);
  }

  /** Başarısız online ödeme iadesini tekrar dener */
  @Post('orders/:id/refund')
  @HttpCode(200)
  @UseGuards(AdminAuthGuard)
  retryRefund(@Param('id') id: string) {
    return this.admin.retryRefund(id);
  }

  @Get('customers')
  @UseGuards(AdminAuthGuard)
  customerList(
    @Query('q') q?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
  ) {
    return this.customers.list(
      (q ?? '').slice(0, 100),
      parseSort(sort),
      Number.parseInt(page ?? '1', 10) || 1,
    );
  }

  @Get('customers/:id')
  @UseGuards(AdminAuthGuard)
  async customer(@Param('id') id: string) {
    const detail = await this.customers.detail(id);
    return { ...detail, referral: await this.referral.adminForCustomer(id) };
  }

  /** Arkadaş davetleri: kim kimi davet etti, ödül verildi mi */
  @Get('referrals')
  @UseGuards(AdminAuthGuard)
  referrals() {
    return this.referral.adminList();
  }

  /** Platform ayarları: ücretsiz teslimat, sürpriz paket fiyat tavanları */
  @Get('settings')
  @UseGuards(AdminAuthGuard)
  getSettings() {
    return this.settings.get();
  }

  @Post('settings')
  @HttpCode(200)
  @UseGuards(AdminAuthGuard)
  updateSettings(
    @Body(new ZodValidationPipe(settingsSchema)) body: PlatformSettingsInput,
  ) {
    return this.settings.update(body);
  }

  /** Yardım merkezi talepleri (?status=OPEN|ANSWERED|CLOSED|ALL) */
  @Get('support')
  @UseGuards(AdminAuthGuard)
  support(@Query('status') status?: string) {
    const s: SupportStatus | 'ALL' =
      status === 'ANSWERED' || status === 'CLOSED' || status === 'ALL' ? status : 'OPEN';
    return this.platform.adminTickets(s);
  }

  @Post('support/:id/reply')
  @HttpCode(200)
  @UseGuards(AdminAuthGuard)
  replySupport(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(supportReplySchema)) body: { reply: string },
  ) {
    return this.platform.reply(id, body.reply);
  }

  @Post('support/:id/close')
  @HttpCode(200)
  @UseGuards(AdminAuthGuard)
  closeSupport(@Param('id') id: string) {
    return this.platform.close(id);
  }

  /** SMS altyapısı yokken bekleyen şifre sıfırlama talepleri (kodlarıyla) */
  @Get('password-resets')
  @UseGuards(AdminAuthGuard)
  passwordResets() {
    return this.resets.pending();
  }
}
