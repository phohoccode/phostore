import { Controller, Get, Inject, Query, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { DatabaseService } from '../../common/database/database.service.js';
import { ZodValidationPipe } from '../../common/pipes/validation.js';

const empty = z.object({}).strict();
@Controller()
export class HealthController {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  @Get('health')
  health(@Req() request: FastifyRequest, @Query(new ZodValidationPipe(empty)) _query: unknown) {
    return { data: { status: 'ok' }, requestId: request.id };
  }

  @Get('ready')
  async ready(
    @Req() request: FastifyRequest,
    @Query(new ZodValidationPipe(empty)) _query: unknown,
  ) {
    await this.database.check();
    return { data: { status: 'ready' }, requestId: request.id };
  }
}
