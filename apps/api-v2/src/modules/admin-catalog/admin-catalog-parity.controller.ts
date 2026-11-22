import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { AdminCatalogReadService } from './admin-catalog-read.service.js';
import { CatalogSyncService, trigger } from '../catalog/catalog-sync.service.js';

/** V1-compatible operational catalog reads, kept separate from draft CRUD. */
@Controller('admin/catalog')
@UseGuards(AdminAuthGuard)
export class AdminCatalogParityController {
  constructor(
    @Inject(AdminCatalogReadService) private readonly catalog: AdminCatalogReadService,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
    @Inject(CatalogSyncService) private readonly sync: CatalogSyncService,
  ) {}

  @Get('products/operational')
  async products(@Query() query: unknown, @Req() request: FastifyRequest) {
    return {
      data: await this.catalog.listOperational(query, this.identity.subject(request)),
      requestId: request.id,
    };
  }

  @Post('sync-runs')
  @HttpCode(202)
  async startSync(@Body() body: unknown, @Req() request: FastifyRequest) {
    const parsed = trigger.safeParse(body);
    if (!parsed.success) throw new BadRequestException('INVALID_SYNC_REQUEST');
    const id = await this.sync.start(parsed.data, this.identity.subject(request));
    return { data: { id, status: 'RUNNING' }, requestId: request.id };
  }

  @Get('products/stats')
  async stats(@Query() query: unknown, @Req() request: FastifyRequest) {
    return {
      data: await this.catalog.stats(query, this.identity.subject(request)),
      requestId: request.id,
    };
  }

  @Get('categories')
  async categories(@Query() query: unknown, @Req() request: FastifyRequest) {
    return {
      data: await this.catalog.categories(query, this.identity.subject(request)),
      requestId: request.id,
    };
  }

  @Get('offers')
  async offers(@Query() query: unknown, @Req() request: FastifyRequest) {
    return {
      data: await this.catalog.offers(query, this.identity.subject(request)),
      requestId: request.id,
    };
  }

  @Get('sync-runs')
  async syncRuns(@Query('id') id: string | undefined, @Req() request: FastifyRequest) {
    return {
      data: await this.catalog.syncRuns(id, this.identity.subject(request)),
      requestId: request.id,
    };
  }

  @Get('sync-runs/:id')
  async syncRun(@Param('id') id: string, @Req() request: FastifyRequest) {
    const rows = await this.catalog.syncRuns(id, this.identity.subject(request));
    if (!rows[0]) return { error: { code: 'SYNC_RUN_NOT_FOUND' }, requestId: request.id };
    return { data: rows[0], requestId: request.id };
  }

  @Get('health')
  async health(@Req() request: FastifyRequest) {
    return {
      data: await this.catalog.health(this.identity.subject(request)),
      requestId: request.id,
    };
  }
}
