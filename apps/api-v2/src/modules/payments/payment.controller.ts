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
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { CustomerAuthGuard, CustomerRequestIdentity } from '../../common/auth/customer-auth.js';
import { ZodValidationPipe } from '../../common/pipes/validation.js';
import { emptyQuery } from '../catalog/catalog-read.model.js';
import { idParam } from '../orders/order-read.model.js';
import { PaymentV2Service } from './payment-service.js';
import { PaymentInboxService } from './payment-inbox.service.js';
import { paymentRawBody } from './payment-http.js';

@Controller('payment/webhooks')
export class PaymentWebhookController {
  constructor(@Inject(PaymentInboxService) private readonly inbox: PaymentInboxService) {}
  @Post('payos')
  @HttpCode(200)
  receive(@Req() req: FastifyRequest) {
    return this.inbox.ingest(paymentRawBody(req));
  }
}
@Controller('customer')
@UseGuards(CustomerAuthGuard)
export class CustomerPaymentController {
  constructor(
    @Inject(PaymentV2Service) private readonly payments: PaymentV2Service,
    @Inject(CustomerRequestIdentity) private readonly identity: CustomerRequestIdentity,
  ) {}
  @Post('checkout/intents/:id/payment')
  @HttpCode(202)
  async reserve(
    @Param(new ZodValidationPipe(idParam)) p: { id: string },
    @Body() body: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.payments.reserve(p.id, body, this.identity.subject(req)),
      requestId: req.id,
    };
  }
  @Get('payments/:id')
  async detail(
    @Param(new ZodValidationPipe(idParam)) p: { id: string },
    @Query(new ZodValidationPipe(emptyQuery)) _q: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.payments.detail(p.id, this.identity.subject(req), 'CUSTOMER'),
      requestId: req.id,
    };
  }
}
@Controller('admin/payments')
@UseGuards(AdminAuthGuard)
export class AdminPaymentController {
  constructor(
    @Inject(PaymentV2Service) private readonly payments: PaymentV2Service,
    @Inject(PaymentInboxService) private readonly inbox: PaymentInboxService,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get(':id')
  async detail(
    @Param(new ZodValidationPipe(idParam)) p: { id: string },
    @Query(new ZodValidationPipe(emptyQuery)) _q: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.payments.detail(p.id, this.identity.subject(req), 'ADMIN'),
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
