import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { AdminAuthGuard } from './admin-auth.guard.js';
import { AdminController } from './admin.controller.js';
import { AdminCustomersService } from './admin-customers.service.js';
import { AdminService } from './admin.service.js';

@Module({
  imports: [OrdersModule],
  controllers: [AdminController],
  providers: [AdminService, AdminCustomersService, AdminAuthGuard],
})
export class AdminModule {}
