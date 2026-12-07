import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { LAUNCH_CITY, type RestaurantSettingsInput } from '@uff/shared';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { restaurantSettingsSchema } from './restaurants.schemas.js';
import { RestaurantsService } from './restaurants.service.js';

// Not: kimlik doğrulama henüz yok. Giriş adımında restoran uçları korunacak.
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
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(restaurantSettingsSchema))
    body: RestaurantSettingsInput,
  ) {
    return this.restaurants.updateSettings(id, body);
  }
}
