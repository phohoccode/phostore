import { Controller, Get, Inject, Query, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { AdminAuditService } from './admin-audit.service.js';

@Controller('admin/audit')
@UseGuards(AdminAuthGuard)
export class AdminAuditController {
  constructor(
    @Inject(AdminAuditService) private readonly audit: AdminAuditService,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}

  @Get()
  async list(@Query() query: unknown, @Req() request: FastifyRequest) {
    return {
      data: await this.audit.list(query, this.identity.subject(request)),
      requestId: request.id,
    };
  }
}
