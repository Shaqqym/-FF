import { Controller, Get, UseGuards } from '@nestjs/common';
import type { CustomerAuth } from '../auth/auth.service.js';
import { CurrentCustomer, CustomerAuthGuard } from '../auth/customer-auth.guard.js';
import { ReferralService } from './referral.service.js';

/** Müşteri: kendi davet kodu ve davet ettikleri */
@Controller('me/referral')
@UseGuards(CustomerAuthGuard)
export class ReferralController {
  constructor(private readonly referral: ReferralService) {}

  @Get()
  summary(@CurrentCustomer() c: CustomerAuth) {
    return this.referral.summary(c.userId);
  }
}
