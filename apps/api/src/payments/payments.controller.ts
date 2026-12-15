import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Logger,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PAYMENT_RETURN_URL, type OrderDto } from '@uff/shared';
import type { Request } from 'express';
import type { CustomerAuth } from '../auth/auth.service.js';
import { CurrentCustomer, CustomerAuthGuard } from '../auth/customer-auth.guard.js';
import { PaymentsService } from './payments.service.js';

/**
 * API'nin dışarıdan erişilen adresi (ödeme sağlayıcısının dönüş adresi için).
 * PUBLIC_API_URL > Railway'in verdiği alan adı > isteğin geldiği adres.
 */
export function publicApiUrl(req: Request): string {
  const env = process.env.PUBLIC_API_URL?.trim();
  if (env) return env.replace(/\/$/, '');
  const railway = process.env.RAILWAY_PUBLIC_DOMAIN?.trim();
  if (railway) return `https://${railway}`;
  return `${req.protocol}://${req.get('host')}`;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Ödeme sonrası tarayıcıda görünen sayfa; uygulamaya geri döndürür. */
export function returnPage(order: OrderDto | null): string {
  const paid = order?.paymentStatus === 'PAID';
  const title = paid
    ? 'Ödeme alındı'
    : order?.paymentStatus === 'AWAITING'
      ? 'Ödeme tamamlanamadı'
      : order
        ? 'Sipariş kapandı'
        : 'Ödeme bulunamadı';
  const text = paid
    ? `Sipariş #${order.code} restorana iletildi. Uygulamaya dönebilirsin.`
    : order?.paymentStatus === 'AWAITING'
      ? 'Kartından para çekilmedi. Uygulamaya dönüp tekrar deneyebilir ya da kapıda ödemeyle yeni sipariş verebilirsin.'
      : 'Uygulamaya dönüp siparişinin durumuna bakabilirsin.';
  const back = `${PAYMENT_RETURN_URL}?siparis=${encodeURIComponent(order?.id ?? '')}&sonuc=${paid ? 'odendi' : 'odenmedi'}`;
  return `<!DOCTYPE html>
<html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)} · ÜFF</title>
<style>
body{font-family:system-ui,-apple-system,sans-serif;background:#faf7f5;color:#222;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}
.box{background:#fff;border-radius:16px;padding:28px 24px;max-width:360px;margin:16px;text-align:center;box-shadow:0 2px 12px #0001}
h1{font-size:22px;margin:8px 0;color:${paid ? '#1a7f37' : '#7A1C2C'}}
p{color:#555;line-height:1.45}
a{display:inline-block;margin-top:12px;background:#7A1C2C;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:600}
</style></head>
<body><div class="box">
<div style="font-size:44px">${paid ? '✅' : '⚠️'}</div>
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(text)}</p>
<a href="${escapeHtml(back)}">Uygulamaya dön</a>
</div>
<script>setTimeout(function(){location.href=${JSON.stringify(back)}},600)</script>
</body></html>`;
}

@Controller()
export class PaymentsController {
  private readonly logger = new Logger(PaymentsController.name);

  constructor(private readonly payments: PaymentsService) {}

  /** Müşteri uygulaması: online kart seçeneği gösterilsin mi */
  @Get('payments/config')
  config() {
    return this.payments.config();
  }

  /** Hesabım > Kayıtlı kartlarım */
  @Get('customer/cards')
  @UseGuards(CustomerAuthGuard)
  cards(@CurrentCustomer() customer: CustomerAuth) {
    return this.payments.savedCards(customer.userId);
  }

  @Delete('customer/cards/:token')
  @UseGuards(CustomerAuthGuard)
  deleteCard(@CurrentCustomer() customer: CustomerAuth, @Param('token') token: string) {
    return this.payments.deleteCard(customer.userId, token.slice(0, 200));
  }

  /** Ödeme sayfasını açar (sipariş ONLINE_CARD ile verilmiş olmalı) */
  @Post('orders/:id/payment')
  @HttpCode(200)
  @UseGuards(CustomerAuthGuard)
  start(
    @CurrentCustomer() customer: CustomerAuth,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.payments.start(id, customer.userId, req.ip ?? '', publicApiUrl(req));
  }

  /** Ödeme sayfası kapanınca uygulama sonucu sorar */
  @Post('orders/:id/payment/check')
  @HttpCode(200)
  @UseGuards(CustomerAuthGuard)
  check(@CurrentCustomer() customer: CustomerAuth, @Param('id') id: string) {
    return this.payments.check(id, customer.userId);
  }

  /**
   * iyzico, ödeme bitince müşterinin tarayıcısıyla buraya token POST eder.
   * Token'a güvenilmez: sonuç sunucudan iyzico'ya sorularak doğrulanır.
   */
  @Post('payments/iyzico/callback')
  @HttpCode(200)
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async iyzicoCallback(@Body() body: Record<string, unknown> | undefined) {
    const token = typeof body?.token === 'string' ? body.token.slice(0, 200) : '';
    let order: OrderDto | null = null;
    try {
      order = await this.payments.handleCallback(token);
    } catch (e) {
      this.logger.warn(`iyzico dönüşü işlenemedi: ${String(e)}`);
    }
    return returnPage(order);
  }
}
