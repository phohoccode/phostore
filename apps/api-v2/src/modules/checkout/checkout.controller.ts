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
import { CustomerAuthGuard, CustomerRequestIdentity } from '../../common/auth/customer-auth.js';
import { ZodValidationPipe } from '../../common/pipes/validation.js';
import { emptyQuery } from '../catalog/catalog-read.model.js';
import { idParam } from '../orders/order-read.model.js';
import { CheckoutQuoteService } from './checkout-quote.service.js';
import { CheckoutWriteService } from './checkout-write.service.js';
import { NATIVE_DOMAIN_RUNTIME } from '../../common/domain/native-domain.tokens.js';
import type { NativeDomainRuntime } from '../../common/domain/native-domain.module.js';
import { parsePurchaseInputs } from '@sumistore/payments';
@Controller('customer/checkout')
@UseGuards(CustomerAuthGuard)
export class CheckoutController {
  constructor(
    @Inject(CheckoutQuoteService) private readonly quotes: CheckoutQuoteService,
    @Inject(CheckoutWriteService) private readonly orders: CheckoutWriteService,
    @Inject(CustomerRequestIdentity) private readonly identity: CustomerRequestIdentity,
    @Inject(NATIVE_DOMAIN_RUNTIME) private readonly native: NativeDomainRuntime,
  ) {}
  @Post('quote')
  @HttpCode(200)
  async quote(@Body() body: unknown, @Req() req: FastifyRequest) {
    if (this.native.payments && this.native.pool && this.native.customer) {
      const customerId = await this.customerId(this.identity.subject(req));
      const input = body as {
        items?: Array<{ productId: string; quantity: number; purchaseInputs?: unknown }>;
        discountCode?: string;
      };
      const items = (input.items ?? []).map((item) => {
        const purchaseInputs = parsePurchaseInputs(item.purchaseInputs);
        return purchaseInputs
          ? {
              productId: item.productId.replace(/^product-/, ''),
              quantity: item.quantity,
              purchaseInputs,
            }
          : { productId: item.productId.replace(/^product-/, ''), quantity: item.quantity };
      });
      return {
        data: await this.native.payments.websiteQuote(customerId, items, input.discountCode),
        requestId: req.id,
      };
    }
    return { data: await this.quotes.quote(body, this.identity.subject(req)), requestId: req.id };
  }
  @Post()
  async create(@Body() body: unknown, @Req() req: FastifyRequest) {
    if (this.native.payments && this.native.pool && this.native.customer) {
      const customerId = await this.customerId(this.identity.subject(req));
      const input = body as {
        productId?: string;
        productToken?: string;
        idempotencyKey?: string;
        checkoutKey?: string;
        quantity?: number;
        quoteToken?: string;
        purchaseInputs?: unknown;
        discountCode?: string;
      };
      const key = input.idempotencyKey ?? input.checkoutKey ?? 'default';
      const data = input.productId
        ? await this.native.payments.websiteCheckout(
            customerId,
            input.productId.replace(/^product-/i, ''),
            key,
            input.quantity ?? 1,
            input.quoteToken,
            parsePurchaseInputs(input.purchaseInputs),
            input.discountCode,
          )
        : await this.native.payments.checkout(
            input.productToken ?? '',
            `website:${customerId}`,
            key,
            input.quantity ?? 1,
            undefined,
            customerId,
            undefined,
            parsePurchaseInputs(input.purchaseInputs),
            input.discountCode,
          );
      return { data, requestId: req.id };
    }
    return { data: await this.orders.create(body, this.identity.subject(req)), requestId: req.id };
  }
  @Get('intents/:id')
  async detail(
    @Param(new ZodValidationPipe(idParam)) params: { id: string },
    @Query(new ZodValidationPipe(emptyQuery)) _query: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.orders.detail(params.id, this.identity.subject(req)),
      requestId: req.id,
    };
  }
  private async customerId(subject: string) {
    const row = (
      await this.native.pool!.query(
        'SELECT customer_id FROM customer_identities WHERE provider_subject=$1 AND verified_at IS NOT NULL LIMIT 1',
        [subject],
      )
    ).rows[0];
    if (!row) throw new Error('CUSTOMER_NOT_FOUND');
    return String(row.customer_id);
  }
}
