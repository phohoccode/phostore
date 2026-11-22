import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { CustomerAuthGuard, CustomerRequestIdentity } from '../../common/auth/customer-auth.js';
import { ZodValidationPipe } from '../../common/pipes/validation.js';
import { orderReferenceParam } from '../orders/order-read.model.js';
import { CustomerRefundService } from './customer-refund.service.js';

@Controller('customer/orders')
@UseGuards(CustomerAuthGuard)
export class CustomerRefundController {
  constructor(
    @Inject(CustomerRefundService) private readonly refunds: CustomerRefundService,
    @Inject(CustomerRequestIdentity) private readonly identity: CustomerRequestIdentity,
  ) {}

  @Post(':id/refund')
  @HttpCode(202)
  async request(
    @Param(new ZodValidationPipe(orderReferenceParam)) params: { id: string },
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    if (
      body !== undefined &&
      body !== null &&
      (typeof body !== 'object' || Object.keys(body).length)
    )
      throw new BadRequestException();
    const data = await this.refunds.request(params.id, this.identity.subject(request));
    return {
      data,
      requestId: request.id,
    };
  }
}
