import { Body, Controller, Get, HttpCode, Inject, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { BotContentService } from './bot-content.service.js';

@Controller('admin')
@UseGuards(AdminAuthGuard)
export class BotContentController {
  constructor(
    @Inject(BotContentService) private readonly service: BotContentService,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get('bot-content') read(@Req() req: FastifyRequest) {
    return this.service
      .read(this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Patch('bot-content') update(@Body() body: unknown, @Req() req: FastifyRequest) {
    return this.service
      .update(body, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Post('bot-content/reset') @HttpCode(200) reset(@Body() body: unknown, @Req() req: FastifyRequest) {
    return this.service
      .update(body, this.identity.subject(req), true)
      .then((data) => ({ data, requestId: req.id }));
  }
  @Post('bot-content/preview') @HttpCode(200) preview(@Body() body: unknown, @Req() req: FastifyRequest) {
    return this.service
      .preview(body, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Get('bot-commands') commands(@Req() req: FastifyRequest) {
    return this.service
      .commands(this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Post('bot-commands/sync') @HttpCode(200) sync(@Body() body: unknown, @Req() req: FastifyRequest) {
    return this.service
      .sync(body, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
}
