import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  EARNINGS_LOCKED_MESSAGE,
  isDateKey,
  trDateKey,
  type CreateOrderRequest,
  type ReportPeriod,
  type UpdateOrderStatusRequest,
} from '@uff/shared';
import {
  earningsUnlocked,
  type CustomerAuth,
  type RestaurantAuth,
} from '../auth/auth.service.js';
import {
  CurrentCustomer,
  CustomerAuthGuard,
  OptionalCustomerAuthGuard,
} from '../auth/customer-auth.guard.js';
import {
  assertOwnRestaurant,
  CurrentRestaurant,
  RestaurantAuthGuard,
} from '../auth/restaurant-auth.guard.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { RestaurantsService } from '../restaurants/restaurants.service.js';
import {
  cancelSchema,
  createOrderSchema,
  refundChoiceSchema,
  updateOrderStatusSchema,
} from './orders.schemas.js';
import { OrdersService } from './orders.service.js';

function parseDate(date: string | undefined): string {
  if (date === undefined || date === '') return trDateKey();
  if (!isDateKey(date))
    throw new BadRequestException('Tarih YYYY-AA-GG biçiminde olmalı');
  return date;
}

// Sipariş verme ve takip müşteri uygulaması için açık (giriş yapan müşterinin
// siparişi hesabına bağlanır). Geçmiş ve iptal müşteri girişi; durum
// değiştirme, sipariş listeleri ve kazanç panel girişi ister.
@Controller()
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly restaurants: RestaurantsService,
  ) {}

  @Post('orders')
  @UseGuards(OptionalCustomerAuthGuard)
  create(
    @CurrentCustomer() customer: CustomerAuth | null,
    @Body(new ZodValidationPipe(createOrderSchema)) body: CreateOrderRequest,
  ) {
    return this.orders.create(body, customer?.userId ?? null);
  }

  @Get('me/orders')
  @UseGuards(CustomerAuthGuard)
  myOrders(@CurrentCustomer() customer: CustomerAuth) {
    return this.orders.listForCustomer(customer.userId);
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  @UseGuards(CustomerAuthGuard)
  cancel(
    @CurrentCustomer() customer: CustomerAuth,
    @Param('id') id: string,
    // Eski uygulamalar gövdede refundTo gönderebilir; yok sayılır, iade karta
    @Body(new ZodValidationPipe(cancelSchema)) _body: unknown,
  ) {
    return this.orders.cancelByCustomer(id, customer.userId);
  }

  /** Eski uygulamalar için: iade tercihi bekleyen siparişi karta iade eder */
  @Post('orders/:id/refund-choice')
  @HttpCode(200)
  @UseGuards(CustomerAuthGuard)
  refundChoice(
    @CurrentCustomer() customer: CustomerAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(refundChoiceSchema)) _body: unknown,
  ) {
    return this.orders.chooseRefund(id, customer.userId);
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
    return this.orders.updateStatus(
      id,
      body.status,
      auth.restaurantId,
      body.courier ?? null,
    );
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
    if (!earningsUnlocked(auth))
      throw new ForbiddenException(EARNINGS_LOCKED_MESSAGE);
    await this.restaurants.ensureExists(id);
    const p: ReportPeriod =
      period === 'week' || period === 'month' ? period : 'day';
    return this.orders.earnings(id, p, parseDate(date));
  }
}
