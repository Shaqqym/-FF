import { Module } from '@nestjs/common';
import { MenuController } from './menu.controller.js';
import { MenuService } from './menu.service.js';
import { RestaurantsController } from './restaurants.controller.js';
import { RestaurantsService } from './restaurants.service.js';

@Module({
  controllers: [RestaurantsController, MenuController],
  providers: [RestaurantsService, MenuService],
  exports: [RestaurantsService],
})
export class RestaurantsModule {}
