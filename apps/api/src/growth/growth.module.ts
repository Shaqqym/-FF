import { Module } from '@nestjs/common';
import { RestaurantsModule } from '../restaurants/restaurants.module.js';
import { AssistantService } from './assistant.service.js';
import { CustomerGrowthService } from './customer-growth.service.js';
import {
  CustomerGrowthController,
  PanelGrowthController,
  PublicGrowthController,
} from './growth.controller.js';
import { RestaurantGrowthService } from './restaurant-growth.service.js';

/** ÜFFpara puanları, bulmaca, yorumlar, kampanyalar, sürpriz paketler ve panel asistanı */
@Module({
  imports: [RestaurantsModule],
  controllers: [
    CustomerGrowthController,
    PublicGrowthController,
    PanelGrowthController,
  ],
  providers: [CustomerGrowthService, RestaurantGrowthService, AssistantService],
})
export class GrowthModule {}
