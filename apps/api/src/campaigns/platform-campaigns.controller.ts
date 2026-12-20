import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { PlatformCampaignInput } from '@uff/shared';
import type { CustomerAuth } from '../auth/auth.service.js';
import { CurrentCustomer, OptionalCustomerAuthGuard } from '../auth/customer-auth.guard.js';
import { AdminAuthGuard } from '../admin/admin-auth.guard.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { PlatformCampaignsService } from './platform-campaigns.service.js';
import { activeSchema, couponSchema, platformCampaignSchema } from './platform-campaigns.schemas.js';

/** Yönetim paneli: ÜFF kampanyaları */
@Controller('admin/platform-campaigns')
@UseGuards(AdminAuthGuard)
export class AdminPlatformCampaignsController {
  constructor(private readonly campaigns: PlatformCampaignsService) {}

  @Get()
  list() {
    return this.campaigns.adminList();
  }

  @Post()
  create(@Body(new ZodValidationPipe(platformCampaignSchema)) body: PlatformCampaignInput) {
    return this.campaigns.create(body);
  }

  @Put(':id')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(platformCampaignSchema)) body: PlatformCampaignInput,
  ) {
    return this.campaigns.update(id, body);
  }

  @Patch(':id/active')
  setActive(@Param('id') id: string, @Body(new ZodValidationPipe(activeSchema)) body: { active: boolean }) {
    return this.campaigns.setActive(id, body.active);
  }

  /** Kullanılmışsa silinmez, durdurulur */
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.campaigns.remove(id);
  }
}

/** Müşteri: geçerli ÜFF kampanyaları ve kupon kontrolü (misafir de görebilir) */
@Controller('platform-campaigns')
@UseGuards(OptionalCustomerAuthGuard)
export class PlatformCampaignsController {
  constructor(private readonly campaigns: PlatformCampaignsService) {}

  @Get()
  list(@CurrentCustomer() c: CustomerAuth | null, @Query('restaurantId') restaurantId?: string) {
    return this.campaigns.listForCustomer(c?.userId ?? null, restaurantId || undefined);
  }

  @Post('coupon')
  @HttpCode(200)
  coupon(
    @CurrentCustomer() c: CustomerAuth | null,
    @Body(new ZodValidationPipe(couponSchema)) body: { code: string; restaurantId: string },
  ) {
    return this.campaigns.checkCoupon(c?.userId ?? null, body.code, body.restaurantId);
  }
}
