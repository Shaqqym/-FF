import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { AccountController } from './account.controller.js';
import { AccountService } from './account.service.js';

@Module({
  imports: [PaymentsModule],
  controllers: [AccountController],
  providers: [AccountService],
})
export class AccountModule {}
