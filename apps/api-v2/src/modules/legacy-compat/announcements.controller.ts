import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { LEGACY_RUNTIME } from './legacy-runtime.tokens.js';
import type { LegacyRuntime } from './legacy-runtime.module.js';

@Controller('public/announcements')
export class LegacyPublicAnnouncementsController {
  constructor(@Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime) {}
  @Get()
  async list(@Query() query: unknown, @Req() request: FastifyRequest) {
    if (!this.runtime.announcements) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await this.runtime.announcements.listPublic(query as never),
      requestId: request.id,
    };
  }
}

@Controller('admin/announcements')
@UseGuards(AdminAuthGuard)
export class LegacyAdminAnnouncementsController {
  constructor(
    @Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get()
  async list(@Query() query: unknown, @Req() request: FastifyRequest) {
    if (!this.runtime.announcements) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await this.runtime.announcements.listAdmin(query as never),
      requestId: request.id,
    };
  }
  @Get(':id')
  async detail(@Param('id') id: string, @Req() request: FastifyRequest) {
    if (!this.runtime.announcements) throw new Error('LEGACY_RUNTIME_DISABLED');
    return { data: await this.runtime.announcements.getAdmin(id), requestId: request.id };
  }
  @Post()
  async create(@Body() body: unknown, @Req() request: FastifyRequest) {
    if (!this.runtime.announcements) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await this.runtime.announcements.create(body as never, this.identity.subject(request)),
      requestId: request.id,
    };
  }
  @Patch(':id')
  async patch(@Param('id') id: string, @Body() body: unknown, @Req() request: FastifyRequest) {
    if (!this.runtime.announcements) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await this.runtime.announcements.patch(
        id,
        body as never,
        this.identity.subject(request),
      ),
      requestId: request.id,
    };
  }
  @Post(':id/publish')
  async publish(@Param('id') id: string, @Req() request: FastifyRequest) {
    if (!this.runtime.announcements) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await this.runtime.announcements.publish(id, this.identity.subject(request)),
      requestId: request.id,
    };
  }
  @Post(':id/archive')
  async archive(@Param('id') id: string, @Req() request: FastifyRequest) {
    if (!this.runtime.announcements) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await this.runtime.announcements.archive(id, this.identity.subject(request)),
      requestId: request.id,
    };
  }
}
