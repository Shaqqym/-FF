import { Module } from '@nestjs/common';
import { IntegrationEventsService } from '../integrations/integration-events.service.js';
import { OrdersGateway } from './orders.gateway.js';

@Module({
  providers: [OrdersGateway, IntegrationEventsService],
  exports: [OrdersGateway, IntegrationEventsService],
})
export class RealtimeModule {}
