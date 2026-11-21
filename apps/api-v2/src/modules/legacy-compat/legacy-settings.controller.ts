import { Body, Controller, Get, Inject, Patch, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { LEGACY_RUNTIME } from './legacy-runtime.tokens.js';
import type { LegacyRuntime } from './legacy-runtime.module.js';
import { createLegacySettingsStore } from './legacy-settings.service.js';

@Controller('admin/settings')
@UseGuards(AdminAuthGuard)
export class LegacySettingsController {
  constructor(
    @Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get() async read(@Req() request: FastifyRequest) {
    if (!this.runtime.pool || !this.runtime.env) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await createLegacySettingsStore(this.runtime.pool, this.runtime.env).read(),
      requestId: request.id,
    };
  }
  @Patch() async update(@Body() body: unknown, @Req() request: FastifyRequest) {
    if (!this.runtime.pool || !this.runtime.env) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await createLegacySettingsStore(this.runtime.pool, this.runtime.env).update(
        body as never,
        this.identity.subject(request),
      ),
      requestId: request.id,
    };
  }
}
