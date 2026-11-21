import { Body, Controller, Get, Inject, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { LEGACY_RUNTIME } from './legacy-runtime.tokens.js';
import type { LegacyRuntime } from './legacy-runtime.module.js';

@Controller('admin/order-resolutions')
@UseGuards(AdminAuthGuard)
export class LegacyOrderResolutionController {
  constructor(
    @Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get()
  async list(@Query() query: Record<string, string>, @Req() request: FastifyRequest) {
    const service = this.runtime.orderResolution;
    if (!service) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await service.list(
        query.status,
        Number(query.page ?? 1),
        Number(query.limit ?? 25),
        query.overdue === 'true',
        query.channel as never,
      ),
      requestId: request.id,
    };
  }
  @Get(':id')
  async detail(@Param('id') id: string, @Req() request: FastifyRequest) {
    const service = this.runtime.orderResolution;
    if (!service) throw new Error('LEGACY_RUNTIME_DISABLED');
    return { data: await service.get(id), requestId: request.id };
  }
  @Post(':id/:action')
  async action(
    @Param('id') id: string,
    @Param('action') action: string,
    @Body()
    body: {
      revision?: number;
      evidence?: { reference?: string; hash?: string };
      reason?: string;
      amountVnd?: number;
    },
    @Req() request: FastifyRequest,
  ) {
    const service = this.runtime.orderResolution;
    if (!service) throw new Error('LEGACY_RUNTIME_DISABLED');
    const allowed = [
      'REVIEW',
      'RECONCILE',
      'PENDING_CONFIRMATION',
      'REFUNDED',
      'REJECTED',
      'RECORD_MANUAL_REFUND',
    ];
    if (!allowed.includes(action)) throw new Error('INVALID_ACTION');
    return {
      data: await service.ownerAction(
        id,
        action as never,
        this.identity.subject(request),
        Number(body.revision),
        body.evidence as never,
        body as never,
      ),
      requestId: request.id,
    };
  }
}
