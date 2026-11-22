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
  BadRequestException,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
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
import { CustomerArtifactService } from './customer-artifact.service.js';
import { HistoricalPurchaseRecoveryService } from './historical-purchase-recovery.service.js';

const historicalRecoveryBody = z.object({
  source: z.enum(['ESCROW', 'SUPPLIER_HISTORY']).default('ESCROW'),
  dryRun: z.boolean().default(true),
}).strict();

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
    @Param(new ZodValidationPipe(idParam, 'INVALID_ID')) p: { id: string },
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    return this.delivery.download(p.id, this.identity.subject(req), reply);
  }
  @Get('purchases/:id/delivery')
  async deliveryStatus(
    @Param(new ZodValidationPipe(idParam, 'INVALID_ID')) p: { id: string },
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
    @Param(new ZodValidationPipe(idParam, 'INVALID_ID')) p: { id: string },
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
    @Param(new ZodValidationPipe(idParam, 'INVALID_ID')) p: { id: string },
    @Query(new ZodValidationPipe(emptyQuery, 'INVALID_QUERY')) _q: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.service.detail(p.id, this.identity.subject(req), 'CUSTOMER'),
      requestId: req.id,
    };
  }
}
@Controller('customer/orders')
@UseGuards(CustomerAuthGuard)
export class CustomerArtifactController {
  constructor(
    @Inject(CustomerArtifactService) private readonly artifacts: CustomerArtifactService,
    @Inject(CustomerRequestIdentity) private readonly identity: CustomerRequestIdentity,
  ) {}
  @Post(':id/download')
  async download(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    if (
      body !== undefined &&
      body !== null &&
      (typeof body !== 'object' || Object.keys(body).length)
    )
      throw new BadRequestException('CUSTOMER_DOWNLOAD_BODY_INVALID');
    const forceZip = new URL(req.url, 'http://api-v2.invalid').searchParams.get('format') === 'zip';
    return this.artifacts.download(id, this.identity.subject(req), forceZip, reply);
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
    @Param(new ZodValidationPipe(idParam, 'INVALID_ID')) p: { id: string },
    @Body(new ZodValidationPipe(deliveryRetryBody, 'INVALID_BODY')) body: { channel: 'WEBSITE' | 'TELEGRAM' },
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.delivery.retry(p.id, this.identity.subject(req), body.channel),
      requestId: req.id,
    };
  }
  @Get(':id')
  async detail(
    @Param(new ZodValidationPipe(idParam, 'INVALID_ID')) p: { id: string },
    @Query(new ZodValidationPipe(emptyQuery, 'INVALID_QUERY')) _q: unknown,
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
    @Param(new ZodValidationPipe(idParam, 'INVALID_ID')) p: { id: string },
    @Body() body: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.inbox.reconcile(p.id, body, this.identity.subject(req)),
      requestId: req.id,
    };
  }
}
@Controller('admin/fulfillment')
@UseGuards(AdminAuthGuard)
export class AdminFulfillmentReadController {
  constructor(
    @Inject(FulfillmentV2Service) private readonly service: FulfillmentV2Service,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
    @Inject(FulfillmentDeliveryService) private readonly delivery: FulfillmentDeliveryService,
    @Inject(HistoricalPurchaseRecoveryService) private readonly historical: HistoricalPurchaseRecoveryService,
  ) {}
  @Get()
  list(@Query() query: unknown, @Req() req: FastifyRequest) {
    return this.service
      .adminList(query, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Get('reconciliation') reconciliation(@Query() query: unknown, @Req() req: FastifyRequest) {
    return this.service
      .adminList(query, this.identity.subject(req), true)
      .then((data) => ({ data, requestId: req.id }));
  }
  @Get('health') health(@Req() req: FastifyRequest) {
    return this.service
      .health(this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Get('metrics') metrics(@Req() req: FastifyRequest) {
    return this.service
      .metrics(this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Get(':id') detail(
    @Param(new ZodValidationPipe(idParam, 'INVALID_ID')) p: { id: string },
    @Query(new ZodValidationPipe(emptyQuery, 'INVALID_QUERY')) _q: unknown,
    @Req() req: FastifyRequest,
  ) {
    return this.service
      .detail(p.id, this.identity.subject(req), 'ADMIN')
      .then((data) => ({ data, requestId: req.id }));
  }
  @Post(':id/manual-review') manualReview(
    @Param(new ZodValidationPipe(idParam, 'INVALID_ID')) p: { id: string },
    @Req() req: FastifyRequest,
  ) {
    return this.service
      .manualReview(p.id, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Post(':id/recover-historical-purchase')
  @HttpCode(200)
  async recoverHistoricalPurchase(
    @Param(new ZodValidationPipe(idParam, 'INVALID_ID')) p: { id: string },
    @Body(new ZodValidationPipe(historicalRecoveryBody, 'INVALID_BODY')) body: z.infer<typeof historicalRecoveryBody>,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.historical.recover(p.id, this.identity.subject(req), body.source, body.dryRun),
      requestId: req.id,
    };
  }
  @Post(':id/retry-delivery') retry(
    @Param(new ZodValidationPipe(idParam, 'INVALID_ID')) p: { id: string },
    @Body(new ZodValidationPipe(deliveryRetryBody, 'INVALID_BODY')) body: { channel: 'WEBSITE' | 'TELEGRAM' },
    @Req() req: FastifyRequest,
  ) {
    return this.delivery
      .retry(p.id, this.identity.subject(req), body.channel)
      .then((data) => ({ data, requestId: req.id }));
  }
}
