import { Body, Controller, Get, Inject, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { OrderResolutionService } from './order-resolution.service.js';

@Controller('admin/order-resolutions')
@UseGuards(AdminAuthGuard)
export class OrderResolutionController {
  constructor(
    @Inject(OrderResolutionService) private readonly service: OrderResolutionService,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get() list(@Query() query: unknown, @Req() req: FastifyRequest) {
    return this.service
      .list(query, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Get(':id') detail(@Param('id') id: string, @Req() req: FastifyRequest) {
    return this.service
      .detail(id, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Post(':id/:action') action(
    @Param('id') id: string,
    @Param('action') action: string,
    @Body() body: unknown,
    @Req() req: FastifyRequest,
  ) {
    return this.service
      .action(id, action, body, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
}
