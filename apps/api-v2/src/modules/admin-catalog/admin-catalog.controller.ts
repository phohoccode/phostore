import { Body, Controller, Delete, Get, Inject, Param, Patch, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { ZodValidationPipe } from '../../common/pipes/validation.js';
import { emptyQuery } from '../catalog/catalog-read.model.js';
import { productId } from './admin-catalog.model.js';
import { AdminCatalogReadService } from './admin-catalog-read.service.js';
import { AdminCatalogWriteService } from './admin-catalog-write.service.js';
import { AdminCatalogImageService } from './admin-catalog-image.service.js';

@Controller('admin/catalog/products')
@UseGuards(AdminAuthGuard)
export class AdminCatalogController {
  constructor(
    @Inject(AdminCatalogReadService) private readonly reads: AdminCatalogReadService,
    @Inject(AdminCatalogWriteService) private readonly writes: AdminCatalogWriteService,
    @Inject(AdminCatalogImageService) private readonly images: AdminCatalogImageService,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get()
  async list(@Query() query: unknown, @Req() request: FastifyRequest) {
    return {
      data: await this.reads.listOperational(query, this.identity.subject(request)),
      requestId: request.id,
    };
  }
  @Get(':id')
  async detail(
    @Param(new ZodValidationPipe(productId)) params: { id: string },
    @Query(new ZodValidationPipe(emptyQuery)) _query: unknown,
    @Req() request: FastifyRequest,
  ) {
    return {
      data: await this.reads.detailOperational(params.id, this.identity.subject(request)),
      requestId: request.id,
    };
  }
  @Patch(':id')
  async update(
    @Param(new ZodValidationPipe(productId)) params: { id: string },
    @Body() body: unknown,
    @Query(new ZodValidationPipe(emptyQuery)) _query: unknown,
    @Req() request: FastifyRequest,
  ) {
    return {
      data: await this.writes.update(params.id, body, this.identity.subject(request), request.id),
      requestId: request.id,
    };
  }

  @Put(':id/website-image')
  async replaceImage(
    @Param(new ZodValidationPipe(productId)) params: { id: string },
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    return {
      data: await this.images.replace(params.id, request.headers['if-match'], body, this.identity.subject(request)),
      requestId: request.id,
    };
  }

  @Delete(':id/website-image')
  async removeImage(
    @Param(new ZodValidationPipe(productId)) params: { id: string },
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    return {
      data: await this.images.remove(params.id, request.headers['if-match'], body, this.identity.subject(request)),
      requestId: request.id,
    };
  }
}
