import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { SupplierReadController } from './supplier-read.controller.js';
import { SupplierReadService } from './supplier-read.service.js';

@Module({
  controllers: [SupplierReadController],
  imports: [AdminAuthModule],
  providers: [SupplierReadService],
})
export class SupplierReadModule {}
