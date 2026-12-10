import { Module } from '@nestjs/common';
import { ImagesModule } from '../images/images.module.js';
import { MenuController } from './menu.controller.js';
import { MenuService } from './menu.service.js';
import { RestaurantsController } from './restaurants.controller.js';
import { RestaurantsService } from './restaurants.service.js';

@Module({
  imports: [ImagesModule],
  controllers: [RestaurantsController, MenuController],
  providers: [RestaurantsService, MenuService],
  exports: [RestaurantsService, MenuService],
})
export class RestaurantsModule {}
