import { Module } from '@nestjs/common';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { SupplierReadController } from './supplier-read.controller.js';
import { SupplierReadService } from './supplier-read.service.js';

@Module({
  controllers: [SupplierReadController],
  providers: [AdminAuthGuard, AdminRequestIdentity, SupplierReadService],
})
export class SupplierReadModule {}
