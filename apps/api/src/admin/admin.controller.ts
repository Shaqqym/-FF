import {
  Body,
  Controller,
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
import { AdminService } from './admin.service.js';

const parsePeriod = (p?: string): ReportPeriod =>
  p === 'week' || p === 'month' ? p : 'day';
const parseDate = (d?: string) => (isDateKey(d) ? d : trDateKey());

/** ÜFF yönetim paneli uçları (/api/admin/...). */
@Controller('admin')
export class AdminController {
  private readonly limiter = new LoginLimiter();

  constructor(private readonly admin: AdminService) {}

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
}
