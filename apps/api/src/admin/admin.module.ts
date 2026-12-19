import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { AdminAuthGuard } from './admin-auth.guard.js';
import { AdminController } from './admin.controller.js';
import { AdminCustomersService } from './admin-customers.service.js';
import { AdminService } from './admin.service.js';
import { ImagesModule } from '../images/images.module.js';
import { MenuImportController } from './menu-import/menu-import.controller.js';
import { MenuImportService } from './menu-import/menu-import.service.js';

@Module({
  imports: [OrdersModule, PaymentsModule, ImagesModule],
  controllers: [AdminController, MenuImportController],
  providers: [AdminService, AdminCustomersService, AdminAuthGuard, MenuImportService],
})
export class AdminModule {}
