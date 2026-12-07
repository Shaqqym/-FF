import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  isDateKey,
  trDateKey,
  type CreateOrderRequest,
  type ReportPeriod,
  type UpdateOrderStatusRequest,
} from '@uff/shared';
import type { RestaurantAuth } from '../auth/auth.service.js';
import {
  assertOwnRestaurant,
  CurrentRestaurant,
  RestaurantAuthGuard,
} from '../auth/restaurant-auth.guard.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { RestaurantsService } from '../restaurants/restaurants.service.js';
import {
  createOrderSchema,
  updateOrderStatusSchema,
} from './orders.schemas.js';
import { OrdersService } from './orders.service.js';

function parseDate(date: string | undefined): string {
  if (date === undefined || date === '') return trDateKey();
  if (!isDateKey(date))
    throw new BadRequestException('Tarih YYYY-AA-GG biçiminde olmalı');
  return date;
}

// Sipariş verme ve takip müşteri uygulaması için açık (müşteri girişi henüz
// yok). Durum değiştirme, sipariş listeleri ve kazanç panel girişi ister.
@Controller()
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly restaurants: RestaurantsService,
  ) {}

  @Post('orders')
  create(
    @Body(new ZodValidationPipe(createOrderSchema)) body: CreateOrderRequest,
  ) {
    return this.orders.create(body);
  }

  @Get('orders/:id')
  get(@Param('id') id: string) {
    return this.orders.get(id);
  }

  @Patch('orders/:id/status')
  @UseGuards(RestaurantAuthGuard)
  updateStatus(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateOrderStatusSchema))
    body: UpdateOrderStatusRequest,
  ) {
    return this.orders.updateStatus(id, body.status, auth.restaurantId);
  }

  @Get('restaurants/:id/orders')
  @UseGuards(RestaurantAuthGuard)
  async listForRestaurant(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Query('scope') scope?: string,
    @Query('date') date?: string,
  ) {
    assertOwnRestaurant(auth, id);
    await this.restaurants.ensureExists(id);
    if (scope === 'history') {
      return this.orders.listForRestaurant(id, 'history', parseDate(date));
    }
    return this.orders.listForRestaurant(
      id,
      scope === 'recent' ? 'recent' : 'active',
    );
  }

  @Get('restaurants/:id/earnings')
  @UseGuards(RestaurantAuthGuard)
  async earnings(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Query('period') period?: string,
    @Query('date') date?: string,
  ) {
    assertOwnRestaurant(auth, id);
    await this.restaurants.ensureExists(id);
    const p: ReportPeriod =
      period === 'week' || period === 'month' ? period : 'day';
    return this.orders.earnings(id, p, parseDate(date));
  }
}
