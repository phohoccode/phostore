import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { CustomerAuthModule } from '../../common/auth/customer-auth.module.js';
import { LegacyParityService } from './legacy-parity.service.js';
import {
  LegacyAdminParityController,
  LegacyCustomerParityController,
  LegacyPublicParityController,
} from './legacy-parity.controller.js';

@Module({
  imports: [AdminAuthModule, CustomerAuthModule],
  providers: [LegacyParityService],
  controllers: [
    LegacyAdminParityController,
    LegacyCustomerParityController,
    LegacyPublicParityController,
  ],
})
export class LegacyParityModule {}
