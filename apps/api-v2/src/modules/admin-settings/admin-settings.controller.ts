import { Body, Controller, Get, Inject, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { ZodValidationPipe } from '../../common/pipes/validation.js';
import { emptyQuery } from '../catalog/catalog-read.model.js';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { AdminSettingsService } from './admin-settings.service.js';

@Controller('admin/settings')
@UseGuards(AdminAuthGuard)
export class AdminSettingsController {
  constructor(
    @Inject(AdminSettingsService) private readonly settings: AdminSettingsService,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get() async read(
    @Req() request: FastifyRequest,
    @Query(new ZodValidationPipe(emptyQuery)) _query: unknown,
  ) {
    return {
      data: await this.settings.read(this.identity.subject(request)),
      requestId: request.id,
    };
  }
  @Patch() async update(@Body() body: unknown, @Req() request: FastifyRequest) {
    return {
      data: await this.settings.update(body, this.identity.subject(request), request.id),
      requestId: request.id,
    };
  }
}
