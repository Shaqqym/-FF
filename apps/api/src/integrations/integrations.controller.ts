import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  isDateKey,
  type IntegrationKeyInput,
  type UpdateOrderStatusRequest,
} from '@uff/shared';
import type { RestaurantAuth } from '../auth/auth.service.js';
import { CurrentRestaurant, RestaurantAuthGuard } from '../auth/restaurant-auth.guard.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { updateOrderStatusSchema } from '../orders/orders.schemas.js';
import {
  CurrentIntegration,
  IntegrationAuthGuard,
  type IntegrationAuth,
} from './integration-auth.guard.js';
import { createKeySchema, setOpenSchema, updateKeySchema } from './integrations.schemas.js';
import { IntegrationsService } from './integrations.service.js';

function intParam(raw: string | undefined, def: number, min: number, max: number): number {
  if (raw === undefined || raw === '') return def;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min) throw new BadRequestException('Geçersiz sayı');
  return Math.min(n, max);
}

/**
 * Sipariş birleştirici / adisyon / POS programları için dış API.
 * Kimlik: restoranın panelden oluşturduğu API anahtarı. Belge: docs/ENTEGRASYON.md
 */
@Controller('integration/v1')
@UseGuards(IntegrationAuthGuard)
export class IntegrationApiController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Get('restaurant')
  restaurant(@CurrentIntegration() auth: IntegrationAuth) {
    return this.integrations.restaurant(auth);
  }

  /** Restoranı sipariş almaya açar/kapatır. Gövde: { isOpen } */
  @Post('restaurant/open')
  @HttpCode(200)
  setOpen(
    @CurrentIntegration() auth: IntegrationAuth,
    @Body(new ZodValidationPipe(setOpenSchema)) body: { isOpen: boolean },
  ) {
    return this.integrations.setOpen(auth, body.isOpen);
  }

  /** ?status=active (varsayılan) | all&from=ISO&to=ISO (en fazla 31 gün) */
  @Get('orders')
  orders(
    @CurrentIntegration() auth: IntegrationAuth,
    @Query('status') status?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.integrations.listOrders(auth, { status, from, to });
  }

  @Get('orders/:id')
  order(@CurrentIntegration() auth: IntegrationAuth, @Param('id') id: string) {
    return this.integrations.getOrder(auth, id);
  }

  /** Gövde: { status, courier?: { name, phone } } */
  @Post('orders/:id/status')
  @HttpCode(200)
  updateStatus(
    @CurrentIntegration() auth: IntegrationAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateOrderStatusSchema)) body: UpdateOrderStatusRequest,
  ) {
    return this.integrations.updateStatus(auth, id, body.status, body.courier ?? null);
  }

  /** ?after=<son olay no>&limit=<en fazla 200> */
  @Get('events')
  events(
    @CurrentIntegration() auth: IntegrationAuth,
    @Query('after') after?: string,
    @Query('limit') limit?: string,
  ) {
    return this.integrations.listEvents(
      auth,
      intParam(after, 0, 0, Number.MAX_SAFE_INTEGER),
      intParam(limit, 100, 1, 200),
    );
  }

  /** ?period=day|week|month&date=YYYY-MM-DD (Türkiye saati) */
  @Get('earnings')
  earnings(
    @CurrentIntegration() auth: IntegrationAuth,
    @Query('period') period?: string,
    @Query('date') date?: string,
  ) {
    if (date !== undefined && date !== '' && !isDateKey(date))
      throw new BadRequestException('Tarih YYYY-AA-GG biçiminde olmalı');
    return this.integrations.earnings(
      auth,
      period === 'week' || period === 'month' ? period : 'day',
      date || undefined,
    );
  }
}

/** Restoran paneli: Entegrasyonlar sayfası (anahtar oluştur, webhook, telefon izni) */
@Controller('restaurant/integrations')
@UseGuards(RestaurantAuthGuard)
export class IntegrationKeysController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Get()
  list(@CurrentRestaurant() auth: RestaurantAuth) {
    return this.integrations.listKeys(auth.restaurantId);
  }

  @Post()
  create(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Body(new ZodValidationPipe(createKeySchema)) body: IntegrationKeyInput,
  ) {
    return this.integrations.createKey(auth, body);
  }

  @Patch(':id')
  update(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateKeySchema)) body: Partial<IntegrationKeyInput>,
  ) {
    return this.integrations.updateKey(auth.restaurantId, id, body);
  }

  @Delete(':id')
  revoke(@CurrentRestaurant() auth: RestaurantAuth, @Param('id') id: string) {
    return this.integrations.revokeKey(auth.restaurantId, id);
  }

  @Post(':id/test')
  @HttpCode(200)
  test(@CurrentRestaurant() auth: RestaurantAuth, @Param('id') id: string) {
    return this.integrations.testWebhook(auth.restaurantId, id);
  }
}
