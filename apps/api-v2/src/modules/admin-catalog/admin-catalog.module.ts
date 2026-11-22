import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { AdminCatalogController } from './admin-catalog.controller.js';
import { AdminCatalogParityController } from './admin-catalog-parity.controller.js';
import { AdminCatalogReadService } from './admin-catalog-read.service.js';
import { AdminCatalogWriteService } from './admin-catalog-write.service.js';
import { CatalogSyncModule } from '../catalog/catalog-sync.module.js';
import { AdminCatalogImageService } from './admin-catalog-image.service.js';

@Module({
  imports: [AdminAuthModule, CatalogSyncModule],
  controllers: [AdminCatalogController, AdminCatalogParityController],
  providers: [AdminCatalogReadService, AdminCatalogWriteService, AdminCatalogImageService],
})
export class AdminCatalogModule {}
