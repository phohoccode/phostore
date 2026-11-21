import { Controller, Get, Inject, Query, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { ZodValidationPipe } from '../../common/pipes/validation.js';
import { OperationalWorkerService } from './operational-worker.service.js';
import { z } from 'zod';

const empty = z.object({}).strict();

@Controller('admin/operations/worker')
@UseGuards(AdminAuthGuard)
export class WorkerController {
  constructor(
    @Inject(OperationalWorkerService) private readonly worker: OperationalWorkerService,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}

  @Get('metrics')
  async metrics(
    @Req() request: FastifyRequest,
    @Query(new ZodValidationPipe(empty)) _query: unknown,
  ) {
    // Authentication is followed by DB membership in the operational read itself.
    return {
      data: await this.worker.metrics(this.identity.subject(request)),
      requestId: request.id,
    };
  }
}
