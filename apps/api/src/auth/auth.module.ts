import { Global, Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { RestaurantAuthGuard } from './restaurant-auth.guard.js';

@Global()
@Module({
  controllers: [AuthController],
  providers: [AuthService, RestaurantAuthGuard],
  exports: [AuthService, RestaurantAuthGuard],
})
export class AuthModule {}
