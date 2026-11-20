import { Module } from '@nestjs/common';
import { CatalogReadController } from './catalog-read.controller.js';
import { CatalogReadService } from './catalog-read.service.js';

@Module({ controllers: [CatalogReadController], providers: [CatalogReadService] })
export class CatalogReadModule {}
