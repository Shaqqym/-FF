import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { LAUNCH_CITY } from '@uff/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { RestaurantsService } from './restaurants.service.js';

const updateRestaurantSchema = z.object({
  isOpen: z.boolean({ error: 'isOpen true veya false olmalı' }),
});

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

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateRestaurantSchema))
    body: { isOpen: boolean },
  ) {
    return this.restaurants.setOpen(id, body.isOpen);
  }
}
