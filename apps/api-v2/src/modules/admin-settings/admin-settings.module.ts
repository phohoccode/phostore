import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { AdminSettingsController } from './admin-settings.controller.js';
import { AdminSettingsService } from './admin-settings.service.js';

@Module({
  imports: [AdminAuthModule],
  controllers: [AdminSettingsController],
  providers: [AdminSettingsService],
})
export class AdminSettingsModule {}
