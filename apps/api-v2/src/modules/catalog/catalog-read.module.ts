import { Module } from '@nestjs/common';
import { CatalogReadController } from './catalog-read.controller.js';
import { CatalogReadService } from './catalog-read.service.js';
import { CatalogTrafficService } from './catalog-traffic.service.js';

@Module({
  controllers: [CatalogReadController],
  providers: [CatalogReadService, CatalogTrafficService],
  exports: [CatalogReadService],
})
export class CatalogReadModule {}
