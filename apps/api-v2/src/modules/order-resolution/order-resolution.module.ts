import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { OrderResolutionController } from './order-resolution.controller.js';
import { OrderResolutionService } from './order-resolution.service.js';

@Module({
  imports: [AdminAuthModule],
  providers: [OrderResolutionService],
  controllers: [OrderResolutionController],
})
export class OrderResolutionModule {}
