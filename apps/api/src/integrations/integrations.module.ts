import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { RestaurantsModule } from '../restaurants/restaurants.module.js';
import { IntegrationAuthGuard } from './integration-auth.guard.js';
import { IntegrationApiController, IntegrationKeysController } from './integrations.controller.js';
import { IntegrationsService } from './integrations.service.js';

@Module({
  imports: [RealtimeModule, OrdersModule, RestaurantsModule],
  controllers: [IntegrationApiController, IntegrationKeysController],
  providers: [IntegrationsService, IntegrationAuthGuard],
})
export class IntegrationsModule {}
