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
import { AnnouncementsService } from './announcements.service.js';

@Controller('public/announcements')
export class PublicAnnouncementsController {
  constructor(@Inject(AnnouncementsService) private readonly service: AnnouncementsService) {}
  @Get() list(@Query() query: unknown, @Req() req: FastifyRequest) {
    return this.service.publicList(query).then((data) => ({ data, requestId: req.id }));
  }
}
@Controller('admin/announcements')
@UseGuards(AdminAuthGuard)
export class AdminAnnouncementsController {
  constructor(
    @Inject(AnnouncementsService) private readonly service: AnnouncementsService,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get() list(@Query() query: unknown, @Req() req: FastifyRequest) {
    return this.service
      .adminList(query, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Get(':id') detail(@Param('id') id: string, @Req() req: FastifyRequest) {
    return this.service
      .detail(id, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Post() create(@Body() body: unknown, @Req() req: FastifyRequest) {
    return this.service
      .create(body, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Patch(':id') update(@Param('id') id: string, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.service
      .update(id, body, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Post(':id/publish') publish(@Param('id') id: string, @Req() req: FastifyRequest) {
    return this.service
      .transition(id, 'PUBLISHED', this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Post(':id/archive') archive(@Param('id') id: string, @Req() req: FastifyRequest) {
    return this.service
      .transition(id, 'ARCHIVED', this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
}
