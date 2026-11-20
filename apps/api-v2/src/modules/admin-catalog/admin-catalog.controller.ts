import { Body, Controller, Get, Inject, Param, Patch, Query, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { ZodValidationPipe } from '../../common/pipes/validation.js';
import { emptyQuery } from '../catalog/catalog-read.model.js';
import { productId } from './admin-catalog.model.js';
import { AdminCatalogReadService } from './admin-catalog-read.service.js';
import { AdminCatalogWriteService } from './admin-catalog-write.service.js';

@Controller('admin/catalog/products')
@UseGuards(AdminAuthGuard)
export class AdminCatalogController {
  constructor(
    @Inject(AdminCatalogReadService) private readonly reads: AdminCatalogReadService,
    @Inject(AdminCatalogWriteService) private readonly writes: AdminCatalogWriteService,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get()
  async list(@Query() query: unknown, @Req() request: FastifyRequest) {
    return {
      data: await this.reads.list(query, this.identity.subject(request)),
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
      data: await this.reads.detail(params.id, this.identity.subject(request)),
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
}
