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
  Res,
  UseGuards,
  HttpException,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { CustomerAuthGuard, CustomerRequestIdentity } from '../../common/auth/customer-auth.js';
import { ZodValidationPipe } from '../../common/pipes/validation.js';
import { emptyQuery } from '../catalog/catalog-read.model.js';
import { idParam, orderReferenceParam } from '../orders/order-read.model.js';
import { PaymentV2Service } from './payment-service.js';
import { PaymentInboxService } from './payment-inbox.service.js';
import { paymentRawBody } from './payment-http.js';
import { PaymentV2Error } from '../../common/filters/http-errors.js';

@Controller(['payment/webhooks', 'webhooks'])
export class PaymentWebhookController {
  constructor(@Inject(PaymentInboxService) private readonly inbox: PaymentInboxService) {}
  @Post('payos')
  @HttpCode(200)
  async receive(@Req() req: FastifyRequest, @Res() reply: FastifyReply) {
    try {
      return reply.code(200).send(await this.inbox.ingest(paymentRawBody(req)));
    } catch (error) {
      const status =
        error instanceof PaymentV2Error && error.safeCode === 'WEBHOOK_INVALID_SIGNATURE'
          ? 400
          : error instanceof HttpException && error.getStatus() === 400
            ? 400
            : 503;
      req.log.warn(
        {
          requestId: req.id,
          code: status === 400 ? 'INVALID_WEBHOOK' : 'PAYMENT_WEBHOOK_PROCESSING_FAILED',
        },
        'payOS webhook rejected',
      );
      return reply.code(status).send({
        error: status === 503 && error instanceof PaymentV2Error && error.safeCode === 'PAYMENT_DISABLED'
          ? 'payment_processing_unavailable'
          : 'payment_webhook_rejected',
        requestId: req.id,
      });
    }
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
  @Post('payments/:id/cancel')
  @HttpCode(200)
  async cancel(
    @Param(new ZodValidationPipe(idParam)) p: { id: string },
    @Body() body: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.payments.cancel(p.id, body, this.identity.subject(req)),
      requestId: req.id,
    };
  }
  @Post('orders/:id/cancel')
  @HttpCode(200)
  async cancelOrder(
    @Param(new ZodValidationPipe(orderReferenceParam)) p: { id: string },
    @Body() body: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.payments.cancelOrder(p.id, body, this.identity.subject(req)),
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
      data: await this.payments.adminDetail(p.id, this.identity.subject(req)),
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
