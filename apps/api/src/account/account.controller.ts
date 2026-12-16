import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import type { DeleteAccountRequest } from '@uff/shared';
import { z } from 'zod';
import type { CustomerAuth } from '../auth/auth.service.js';
import {
  CurrentCustomer,
  CustomerAuthGuard,
} from '../auth/customer-auth.guard.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { AccountService } from './account.service.js';

const deleteAccountSchema = z.object({
  password: z
    .string({ error: 'Şifre gerekli' })
    .min(1, 'Şifre gerekli')
    .max(100),
});

/** Müşteri uygulaması: Hesabım > Güvenlik > Hesabımı sil */
@Controller('auth/customer')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Post('delete-account')
  @HttpCode(200)
  @UseGuards(CustomerAuthGuard)
  deleteAccount(
    @CurrentCustomer() auth: CustomerAuth,
    @Body(new ZodValidationPipe(deleteAccountSchema))
    body: DeleteAccountRequest,
  ) {
    return this.account.deleteCustomer(auth.userId, body.password);
  }
}
