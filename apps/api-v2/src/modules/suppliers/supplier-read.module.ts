import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import {
  AdminSupplierWalletController,
  SupplierReadController,
} from './supplier-read.controller.js';
import { SupplierReadService } from './supplier-read.service.js';
import { SupplierOperationsController } from './supplier-operations.controller.js';
import { SupplierOperationsService } from './supplier-operations.service.js';
import { CatalogSyncModule } from '../catalog/catalog-sync.module.js';

@Module({
  controllers: [
    SupplierReadController,
    SupplierOperationsController,
    AdminSupplierWalletController,
  ],
  imports: [AdminAuthModule, CatalogSyncModule],
  providers: [SupplierReadService, SupplierOperationsService],
})
export class SupplierReadModule {}
