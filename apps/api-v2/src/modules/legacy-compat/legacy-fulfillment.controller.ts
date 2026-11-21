import { Controller, Get, Inject, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { LEGACY_RUNTIME } from './legacy-runtime.tokens.js';
import type { LegacyRuntime } from './legacy-runtime.module.js';

@Controller('admin/fulfillment')
@UseGuards(AdminAuthGuard)
export class LegacyFulfillmentController {
  constructor(
    @Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get()
  async list(@Query() query: Record<string, unknown>, @Req() request: FastifyRequest) {
    if (!this.runtime.fulfillmentRead) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await this.runtime.fulfillmentRead.list(query as never, this.role(request)),
      requestId: request.id,
    };
  }
  @Get('reconciliation')
  async reconciliation(@Query() query: Record<string, unknown>, @Req() request: FastifyRequest) {
    if (!this.runtime.fulfillmentRead) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await this.runtime.fulfillmentRead.list(
        { ...query, attentionOnly: true } as never,
        this.role(request),
      ),
      requestId: request.id,
    };
  }
  @Get('health')
  async health(@Req() request: FastifyRequest) {
    if (!this.runtime.fulfillmentRead) throw new Error('LEGACY_RUNTIME_DISABLED');
    return { data: await this.runtime.fulfillmentRead.health(), requestId: request.id };
  }
  @Get('metrics')
  async metrics(@Req() request: FastifyRequest) {
    if (!this.runtime.fulfillmentRead) throw new Error('LEGACY_RUNTIME_DISABLED');
    return { data: await this.runtime.fulfillmentRead.metrics(), requestId: request.id };
  }
  @Get(':id')
  async detail(@Param('id') id: string, @Req() request: FastifyRequest) {
    if (!this.runtime.fulfillmentRead) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await this.runtime.fulfillmentRead.detail(id, this.role(request)),
      requestId: request.id,
    };
  }
  @Post(':id/retry-delivery')
  async retry(@Param('id') id: string, @Req() request: FastifyRequest) {
    if (!this.runtime.fulfillmentRead) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await this.runtime.fulfillmentRead.retryDelivery(id, this.identity.subject(request)),
      requestId: request.id,
    };
  }
  @Post(':id/manual-review')
  async review(@Param('id') id: string, @Req() request: FastifyRequest) {
    if (!this.runtime.fulfillmentRead) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await this.runtime.fulfillmentRead.manualReview(id, this.identity.subject(request)),
      requestId: request.id,
    };
  }
  private role(request: FastifyRequest) {
    return (request as FastifyRequest & { adminIdentity?: { role?: string } }).adminIdentity
      ?.role === 'owner'
      ? 'owner'
      : ('admin' as const);
  }
}
