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
  trDateKey,
  type AdminCustomerSort,
  type AdminLoginResponse,
  type ReportPeriod,
} from '@uff/shared';
import { AdminAuthGuard, ADMIN_DISABLED_MESSAGE } from './admin-auth.guard.js';
import {
  adminPassword,
  LoginLimiter,
  passwordMatches,
  signAdminToken,
} from './admin-token.js';
import { AdminCustomersService } from './admin-customers.service.js';
import { AdminService } from './admin.service.js';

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

/** ÜFF yönetim paneli uçları (/api/admin/...). */
@Controller('admin')
export class AdminController {
  private readonly limiter = new LoginLimiter();

  constructor(
    private readonly admin: AdminService,
    private readonly customers: AdminCustomersService,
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
  customer(@Param('id') id: string) {
    return this.customers.detail(id);
  }
}
