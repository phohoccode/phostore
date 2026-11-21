import { Module } from '@nestjs/common';
import { AdminAuthModule } from '../../common/auth/admin-auth.module.js';
import { AdminCatalogController } from './admin-catalog.controller.js';
import { AdminCatalogParityController } from './admin-catalog-parity.controller.js';
import { AdminCatalogReadService } from './admin-catalog-read.service.js';
import { AdminCatalogWriteService } from './admin-catalog-write.service.js';

@Module({
  imports: [AdminAuthModule],
  controllers: [AdminCatalogController, AdminCatalogParityController],
  providers: [AdminCatalogReadService, AdminCatalogWriteService],
})
export class AdminCatalogModule {}
