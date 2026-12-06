import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { CreateOrderRequest, UpdateOrderStatusRequest } from '@uff/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { RestaurantsService } from '../restaurants/restaurants.service.js';
import {
  createOrderSchema,
  updateOrderStatusSchema,
} from './orders.schemas.js';
import { OrdersService } from './orders.service.js';

// Not: kimlik doğrulama henüz yok. Giriş adımında müşteri yalnızca kendi
// siparişini, restoran yalnızca kendi siparişlerini görecek.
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
  updateStatus(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateOrderStatusSchema))
    body: UpdateOrderStatusRequest,
  ) {
    return this.orders.updateStatus(id, body.status);
  }

  @Get('restaurants/:id/orders')
  async listForRestaurant(
    @Param('id') id: string,
    @Query('scope') scope?: string,
  ) {
    await this.restaurants.ensureExists(id);
    return this.orders.listForRestaurant(
      id,
      scope === 'recent' ? 'recent' : 'active',
    );
  }
}
