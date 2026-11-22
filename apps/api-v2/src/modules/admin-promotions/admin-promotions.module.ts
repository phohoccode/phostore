import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { AdminPromotionsController, PublicPromotionsController } from './admin-promotions.controller.js';
import { AdminPromotionsReadService } from './admin-promotions-read.service.js';
import { AdminPromotionsWriteService } from './admin-promotions-write.service.js';
@Module({
  imports: [AdminAuthModule],
  controllers: [AdminPromotionsController, PublicPromotionsController],
  providers: [AdminPromotionsReadService, AdminPromotionsWriteService],
})
export class AdminPromotionsModule {}
