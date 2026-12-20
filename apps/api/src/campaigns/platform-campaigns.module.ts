import { Global, Module } from '@nestjs/common';
import { AdminAuthGuard } from '../admin/admin-auth.guard.js';
import {
  AdminPlatformCampaignsController,
  PlatformCampaignsController,
} from './platform-campaigns.controller.js';
import { PlatformCampaignsService } from './platform-campaigns.service.js';

/** ÜFF kampanyaları (yönetim panelinden; maliyeti ÜFF karşılar) */
@Global()
@Module({
  controllers: [AdminPlatformCampaignsController, PlatformCampaignsController],
  providers: [PlatformCampaignsService, AdminAuthGuard],
  exports: [PlatformCampaignsService],
})
export class PlatformCampaignsModule {}
