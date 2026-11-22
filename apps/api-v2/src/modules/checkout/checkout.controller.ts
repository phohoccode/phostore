import {
  Body,
  Controller,
  Get,
  Header,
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
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { WebsitePaymentService } from '../payments/website-payment.service.js';
@Controller('checkout')
@UseGuards(CustomerAuthGuard)
export class WebsiteCartQuoteController {
  constructor(
    @Inject(CheckoutQuoteService) private readonly quotes: CheckoutQuoteService,
    @Inject(CustomerRequestIdentity) private readonly identity: CustomerRequestIdentity,
  ) {}

  @Post('quote')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store, private')
  async quote(@Body() body: unknown, @Req() req: FastifyRequest) {
    return {
      data: await this.quotes.quoteWebsiteCart(body, this.identity.subject(req)),
      requestId: req.id,
    };
  }
}

@Controller('checkout')
@UseGuards(CustomerAuthGuard)
export class WebsiteCheckoutController {
  constructor(
    @Inject(CheckoutWriteService) private readonly orders: CheckoutWriteService,
    @Inject(CustomerRequestIdentity) private readonly identity: CustomerRequestIdentity,
    @Inject(WebsitePaymentService) private readonly payments: WebsitePaymentService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}
  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store, private')
  async create(@Body() body: unknown, @Req() req: FastifyRequest) {
    const subject = this.identity.subject(req);
    const intent = await this.orders.websiteCreate(body, subject);
    return {
      data: this.config.API_V2_PAYMENT_ENABLED
        ? await this.payments.create(intent.id, subject)
        : intent,
      requestId: req.id,
    };
  }

  @Get(':token')
  @Header('Cache-Control', 'no-store, private')
  async status(@Param('token') token: string, @Req() req: FastifyRequest) {
    return {
      data: await this.payments.status(token, this.identity.subject(req)),
      requestId: req.id,
    };
  }

  @Post(':token/cancel')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store, private')
  async cancel(
    @Param('token') token: string,
    @Body() body: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.payments.cancel(token, body, this.identity.subject(req)),
      requestId: req.id,
    };
  }
}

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
