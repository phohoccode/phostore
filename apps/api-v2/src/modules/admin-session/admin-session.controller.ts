import { Controller, Get, Inject, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { AdminSessionService } from './admin-session.service.js';

@Controller('admin/session')
@UseGuards(AdminAuthGuard)
export class AdminSessionController {
  constructor(
    @Inject(AdminSessionService) private readonly sessions: AdminSessionService,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}

  @Get()
  async read(@Req() request: FastifyRequest) {
    return {
      data: await this.sessions.read(this.identity.subject(request)),
      requestId: request.id,
    };
  }
}
