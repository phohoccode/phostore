import { Controller, Get, Inject, Query, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { DatabaseService } from '../../common/database/database.service.js';
import { ZodValidationPipe } from '../../common/pipes/validation.js';

const empty = z.object({}).strict();
@Controller()
export class HealthController {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}

  @Get('health')
  health(@Req() request: FastifyRequest, @Query(new ZodValidationPipe(empty)) _query: unknown) {
    return {
      status: 'ok',
      service: 'api',
      requestId: request.id,
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  async ready(
    @Req() request: FastifyRequest,
    @Query(new ZodValidationPipe(empty)) _query: unknown,
    @Res() reply: FastifyReply,
  ) {
    if (!this.config.DATABASE_URL)
      return reply
        .code(503)
        .send({ status: 'not_ready', database: 'not_configured', requestId: request.id });
    try {
      await this.database.check();
      return reply
        .code(200)
        .send({ status: 'ready', database: 'available', requestId: request.id });
    } catch {
      return reply
        .code(503)
        .send({ status: 'not_ready', database: 'unavailable', requestId: request.id });
    }
  }
}
