import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AccountModule } from './account/account.module.js';
import { AdminModule } from './admin/admin.module.js';
import { AuthModule } from './auth/auth.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { GrowthModule } from './growth/growth.module.js';
import { RestaurantsModule } from './restaurants/restaurants.module.js';
import { IntegrationsModule } from './integrations/integrations.module.js';
import { ImagesModule } from './images/images.module.js';
import { HealthModule } from './health/health.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { PlatformModule } from './platform/platform.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    PlatformModule,
    HealthModule,
    RealtimeModule,
    PaymentsModule,
    ImagesModule,
    RestaurantsModule,
    OrdersModule,
    GrowthModule,
    AdminModule,
    AccountModule,
    IntegrationsModule,
  ],
})
export class AppModule {}
