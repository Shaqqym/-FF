import { Global, Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { CustomerAuthController } from './customer-auth.controller.js';
import {
  CustomerAuthGuard,
  OptionalCustomerAuthGuard,
} from './customer-auth.guard.js';
import { RestaurantAuthGuard } from './restaurant-auth.guard.js';

@Global()
@Module({
  controllers: [AuthController, CustomerAuthController],
  providers: [
    AuthService,
    RestaurantAuthGuard,
    CustomerAuthGuard,
    OptionalCustomerAuthGuard,
  ],
  exports: [
    AuthService,
    RestaurantAuthGuard,
    CustomerAuthGuard,
    OptionalCustomerAuthGuard,
  ],
})
export class AuthModule {}
