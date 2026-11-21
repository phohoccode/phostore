import { Body, Controller, Get, Inject, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { LEGACY_RUNTIME } from './legacy-runtime.tokens.js';
import type { LegacyRuntime } from './legacy-runtime.module.js';

@Controller('admin/suppliers')
@UseGuards(AdminAuthGuard)
export class LegacySupplierSpecificController {
  constructor(
    @Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get('canboso/:endpoint')
  async canboso(
    @Param('endpoint') endpoint: 'products' | 'balance' | 'orders',
    @Query() q: Record<string, string>,
    @Req() request: FastifyRequest,
  ) {
    const read = this.runtime.catalog?.canbosoRead;
    if (!read) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: { snapshot: await read.snapshot(endpoint, Number(q.page ?? 1), Number(q.limit ?? 50)) },
      requestId: request.id,
    };
  }
  @Post('canboso/refresh')
  async canbosoRefresh(
    @Body() body: { endpoint: 'products' | 'balance' | 'orders' },
    @Req() request: FastifyRequest,
  ) {
    const read = this.runtime.catalog?.canbosoRead;
    if (!read) throw new Error('LEGACY_RUNTIME_DISABLED');
    return { data: { snapshot: await read.refresh(body.endpoint) }, requestId: request.id };
  }
  @Get('vuavia/status')
  async vuaviaStatus(@Req() request: FastifyRequest) {
    const read = this.runtime.catalog?.vuaviaRead;
    if (!read) throw new Error('LEGACY_RUNTIME_DISABLED');
    return { data: await read.status(), requestId: request.id };
  }
  @Get('vuavia/balance')
  async vuaviaBalance(@Req() request: FastifyRequest) {
    const read = this.runtime.catalog?.vuaviaRead;
    if (!read) throw new Error('LEGACY_RUNTIME_DISABLED');
    return { data: { snapshot: await read.snapshot('balance') }, requestId: request.id };
  }
  @Get('vuavia/products')
  async vuaviaProducts(@Query() q: Record<string, string>, @Req() request: FastifyRequest) {
    const read = this.runtime.catalog?.vuaviaRead;
    if (!read) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await read.listProducts({
        page: Number(q.page ?? 0),
        size: Number(q.size ?? 20),
        q: q.q,
        categoryId: q.categoryId ? Number(q.categoryId) : undefined,
        sort: q.sort as never,
      }),
      requestId: request.id,
    };
  }
  @Get('vuavia/orders')
  async vuaviaOrders(@Query() q: Record<string, string>, @Req() request: FastifyRequest) {
    const read = this.runtime.catalog?.vuaviaRead;
    if (!read) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await read.listOrders({ page: Number(q.page ?? 0), size: Number(q.size ?? 20) }),
      requestId: request.id,
    };
  }
  @Get('vuavia/orders/:id')
  async vuaviaOrder(@Param('id') id: string, @Req() request: FastifyRequest) {
    const read = this.runtime.catalog?.vuaviaRead;
    if (!read) throw new Error('LEGACY_RUNTIME_DISABLED');
    return { data: await read.order(Number(id)), requestId: request.id };
  }
  @Get('vuavia/reconciliation')
  async vuaviaReconciliation(@Query() q: Record<string, string>, @Req() request: FastifyRequest) {
    const read = this.runtime.catalog?.vuaviaRead;
    if (!read) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await read.reconciliation(Number(q.page ?? 0), Number(q.size ?? 20)),
      requestId: request.id,
    };
  }
  @Post('vuavia/refresh')
  async vuaviaRefresh(
    @Body() body: { endpoint: 'products' | 'balance' | 'orders' },
    @Req() request: FastifyRequest,
  ) {
    const read = this.runtime.catalog?.vuaviaRead;
    if (!read) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: { snapshot: await read.refresh(body.endpoint, this.identity.subject(request)) },
      requestId: request.id,
    };
  }
}
