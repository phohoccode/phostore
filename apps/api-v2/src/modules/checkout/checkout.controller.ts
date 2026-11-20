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
@Controller('customer/checkout')
@UseGuards(CustomerAuthGuard)
export class CheckoutController {
  constructor(
    @Inject(CheckoutQuoteService) private readonly quotes: CheckoutQuoteService,
    @Inject(CheckoutWriteService) private readonly orders: CheckoutWriteService,
    @Inject(CustomerRequestIdentity) private readonly identity: CustomerRequestIdentity,
  ) {}
  @Post('quote')
  @HttpCode(200)
  async quote(@Body() body: unknown, @Req() req: FastifyRequest) {
    return { data: await this.quotes.quote(body, this.identity.subject(req)), requestId: req.id };
  }
  @Post()
  async create(@Body() body: unknown, @Req() req: FastifyRequest) {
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
}
