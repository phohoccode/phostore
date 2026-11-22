import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { CustomerAuthModule } from '../../common/auth/customer-auth.module.js';
import { AdminReadService } from './admin-read.service.js';
import {
  AdminReadController,
  CustomerReadController,
} from './admin-read.controller.js';

@Module({
  imports: [AdminAuthModule, CustomerAuthModule],
  providers: [AdminReadService],
  controllers: [
    AdminReadController,
    CustomerReadController,
  ],
})
export class AdminReadModule {}
