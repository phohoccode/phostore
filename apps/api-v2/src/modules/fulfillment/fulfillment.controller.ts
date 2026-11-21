import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
  Res,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { CustomerAuthGuard, CustomerRequestIdentity } from '../../common/auth/customer-auth.js';
import { ZodValidationPipe } from '../../common/pipes/validation.js';
import { emptyQuery } from '../catalog/catalog-read.model.js';
import { idParam } from '../orders/order-read.model.js';
import { FulfillmentV2Service } from './fulfillment.service.js';
import { FulfillmentInboxService } from './fulfillment-inbox.service.js';
import { fulfillmentRawBody } from '../payments/payment-http.js';
import { FulfillmentDeliveryService } from './fulfillment-delivery.service.js';
import { deliveryRetryBody } from './fulfillment.model.js';

@Controller('internal/fulfillment')
export class FulfillmentWebhookController {
  constructor(@Inject(FulfillmentInboxService) private readonly inbox: FulfillmentInboxService) {}
  @Post('evidence')
  @HttpCode(200)
  receive(@Req() req: FastifyRequest) {
    const signature = req.headers['x-v2-evidence-signature'],
      time = req.headers['x-v2-evidence-timestamp'];
    return this.inbox.ingest(
      fulfillmentRawBody(req),
      typeof signature === 'string' ? signature : undefined,
      typeof time === 'string' ? time : undefined,
    );
  }
}
@Controller('customer')
@UseGuards(CustomerAuthGuard)
export class CustomerFulfillmentController {
  constructor(
    @Inject(FulfillmentV2Service) private readonly service: FulfillmentV2Service,
    @Inject(CustomerRequestIdentity) private readonly identity: CustomerRequestIdentity,
    @Inject(FulfillmentDeliveryService) private readonly delivery: FulfillmentDeliveryService,
  ) {}
  @Get('purchases/:id/download')
  async download(
    @Param(new ZodValidationPipe(idParam)) p: { id: string },
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    return this.delivery.download(p.id, this.identity.subject(req), reply);
  }
  @Get('purchases/:id/delivery')
  async deliveryStatus(
    @Param(new ZodValidationPipe(idParam)) p: { id: string },
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.service.deliveryStatus(p.id, this.identity.subject(req)),
      requestId: req.id,
    };
  }
  @Post('payments/:id/purchase')
  @HttpCode(202)
  async reserve(
    @Param(new ZodValidationPipe(idParam)) p: { id: string },
    @Body() body: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.service.reserve(p.id, body, this.identity.subject(req)),
      requestId: req.id,
    };
  }
  @Get('purchases/:id')
  async detail(
    @Param(new ZodValidationPipe(idParam)) p: { id: string },
    @Query(new ZodValidationPipe(emptyQuery)) _q: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.service.detail(p.id, this.identity.subject(req), 'CUSTOMER'),
      requestId: req.id,
    };
  }
}
@Controller('admin/purchases')
@UseGuards(AdminAuthGuard)
export class AdminFulfillmentController {
  constructor(
    @Inject(FulfillmentV2Service) private readonly service: FulfillmentV2Service,
    @Inject(FulfillmentInboxService) private readonly inbox: FulfillmentInboxService,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
    @Inject(FulfillmentDeliveryService) private readonly delivery: FulfillmentDeliveryService,
  ) {}
  @Post(':id/delivery-retry')
  @HttpCode(202)
  async retry(
    @Param(new ZodValidationPipe(idParam)) p: { id: string },
    @Body(new ZodValidationPipe(deliveryRetryBody)) body: { channel: 'WEBSITE' | 'TELEGRAM' },
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.delivery.retry(p.id, this.identity.subject(req), body.channel),
      requestId: req.id,
    };
  }
  @Get(':id')
  async detail(
    @Param(new ZodValidationPipe(idParam)) p: { id: string },
    @Query(new ZodValidationPipe(emptyQuery)) _q: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.service.detail(p.id, this.identity.subject(req), 'ADMIN'),
      requestId: req.id,
    };
  }
  @Post(':id/reconcile')
  @HttpCode(200)
  async reconcile(
    @Param(new ZodValidationPipe(idParam)) p: { id: string },
    @Body() body: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.inbox.reconcile(p.id, body, this.identity.subject(req)),
      requestId: req.id,
    };
  }
}
