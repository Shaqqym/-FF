import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  LAUNCH_CITY,
  type BlockCustomerRequest,
  type CourierDto,
  type RestaurantSettingsInput,
} from '@uff/shared';
import { AuthService, type RestaurantAuth } from '../auth/auth.service.js';
import {
  assertOwnRestaurant,
  bearerToken,
  CurrentRestaurant,
  RestaurantAuthGuard,
} from '../auth/restaurant-auth.guard.js';
import { readImageBody } from '../images/images.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import {
  blockCustomerSchema,
  couriersSchema,
  restaurantSettingsSchema,
} from './restaurants.schemas.js';
import { RestaurantsService } from './restaurants.service.js';

// Liste ve detay müşteri uygulaması için açık; değişiklik panel girişi ister.
@Controller('restaurants')
export class RestaurantsController {
  constructor(
    private readonly restaurants: RestaurantsService,
    private readonly auth: AuthService,
  ) {}

  @Get()
  async list(
    @Query('city') city?: string,
    @Headers('authorization') authorization?: string,
  ) {
    const tester = await this.auth.isTester(bearerToken(authorization));
    return this.restaurants.list(city ?? LAUNCH_CITY.slug, tester);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.restaurants.get(id);
  }

  /** Restoran ayarları (açık/kapalı dahil); gönderilen alanlar güncellenir. */
  @Patch(':id')
  @UseGuards(RestaurantAuthGuard)
  update(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(restaurantSettingsSchema))
    body: RestaurantSettingsInput,
  ) {
    assertOwnRestaurant(auth, id);
    return this.restaurants.updateSettings(id, body);
  }

  /** Kapak fotoğrafı yükle: gövde dosyanın kendisi (Content-Type: image/jpeg). */
  @Put(':id/image')
  @UseGuards(RestaurantAuthGuard)
  async uploadImage(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    assertOwnRestaurant(auth, id);
    return this.restaurants.setImage(id, await readImageBody(req));
  }

  @Delete(':id/image')
  @UseGuards(RestaurantAuthGuard)
  removeImage(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
  ) {
    assertOwnRestaurant(auth, id);
    return this.restaurants.setImage(id, null);
  }

  /** Kayıtlı kuryeler (yola çıkarken seçilir) */
  @Get(':id/couriers')
  @UseGuards(RestaurantAuthGuard)
  couriers(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
  ) {
    assertOwnRestaurant(auth, id);
    return this.restaurants.couriers(id);
  }

  @Put(':id/couriers')
  @UseGuards(RestaurantAuthGuard)
  setCouriers(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(couriersSchema))
    body: { couriers: CourierDto[] },
  ) {
    assertOwnRestaurant(auth, id);
    return this.restaurants.setCouriers(id, body.couriers);
  }

  /** Sipariş vermesi engellenen müşteriler */
  @Get(':id/blocks')
  @UseGuards(RestaurantAuthGuard)
  blocks(@CurrentRestaurant() auth: RestaurantAuth, @Param('id') id: string) {
    assertOwnRestaurant(auth, id);
    return this.restaurants.blocks(id);
  }

  @Post(':id/blocks')
  @UseGuards(RestaurantAuthGuard)
  block(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(blockCustomerSchema))
    body: BlockCustomerRequest,
  ) {
    assertOwnRestaurant(auth, id);
    return this.restaurants.block(id, body.orderId, body.reason ?? null);
  }

  @Delete(':id/blocks/:blockId')
  @UseGuards(RestaurantAuthGuard)
  unblock(
    @CurrentRestaurant() auth: RestaurantAuth,
    @Param('id') id: string,
    @Param('blockId') blockId: string,
  ) {
    assertOwnRestaurant(auth, id);
    return this.restaurants.unblock(id, blockId);
  }
}
