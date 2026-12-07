import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { LAUNCH_CITY, type RestaurantSettingsInput } from '@uff/shared';
import type { RestaurantAuth } from '../auth/auth.service.js';
import {
  assertOwnRestaurant,
  CurrentRestaurant,
  RestaurantAuthGuard,
} from '../auth/restaurant-auth.guard.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { restaurantSettingsSchema } from './restaurants.schemas.js';
import { RestaurantsService } from './restaurants.service.js';

// Liste ve detay müşteri uygulaması için açık; değişiklik panel girişi ister.
@Controller('restaurants')
export class RestaurantsController {
  constructor(private readonly restaurants: RestaurantsService) {}

  @Get()
  list(@Query('city') city?: string) {
    return this.restaurants.list(city ?? LAUNCH_CITY.slug);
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
}
