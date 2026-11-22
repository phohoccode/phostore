import { Controller, Get, Inject, Param, Query, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { CustomerAuthGuard, CustomerRequestIdentity } from '../../common/auth/customer-auth.js';
import { ZodValidationPipe } from '../../common/pipes/validation.js';
import { emptyQuery } from '../catalog/catalog-read.model.js';
import { idParam, orderReferenceParam } from './order-read.model.js';
import { OrderReadService } from './order-read.service.js';

@Controller('admin/orders')
@UseGuards(AdminAuthGuard)
export class AdminOrderReadController {
  constructor(
    @Inject(OrderReadService) private readonly orders: OrderReadService,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get()
  async list(@Query() query: unknown, @Req() request: FastifyRequest) {
    return {
      data: await this.orders.list(query, this.identity.subject(request), 'ADMIN'),
      requestId: request.id,
    };
  }
  @Get(':id')
  async detail(
    @Param(new ZodValidationPipe(idParam, 'INVALID_ORDER_ID')) params: { id: string },
    @Query(new ZodValidationPipe(emptyQuery, 'INVALID_QUERY')) _query: unknown,
    @Req() request: FastifyRequest,
  ) {
    return {
      data: await this.orders.detail(params.id, this.identity.subject(request), 'ADMIN'),
      requestId: request.id,
    };
  }
}
@Controller('customer/orders')
@UseGuards(CustomerAuthGuard)
export class CustomerOrderReadController {
  constructor(
    @Inject(OrderReadService) private readonly orders: OrderReadService,
    @Inject(CustomerRequestIdentity) private readonly identity: CustomerRequestIdentity,
  ) {}
  @Get()
  async list(@Query() query: unknown, @Req() request: FastifyRequest) {
    return {
      data: await this.orders.list(query, this.identity.subject(request), 'CUSTOMER'),
      requestId: request.id,
    };
  }
  @Get(':id/delivery')
  async delivery(
    @Param(new ZodValidationPipe(orderReferenceParam)) params: { id: string },
    @Query(new ZodValidationPipe(emptyQuery)) _query: unknown,
    @Req() request: FastifyRequest,
  ) {
    return {
      data: await this.orders.delivery(params.id, this.identity.subject(request)),
      requestId: request.id,
    };
  }
  @Get(':id')
  async detail(
    @Param(new ZodValidationPipe(orderReferenceParam)) params: { id: string },
    @Query(new ZodValidationPipe(emptyQuery)) _query: unknown,
    @Req() request: FastifyRequest,
  ) {
    return {
      data: await this.orders.detail(params.id, this.identity.subject(request), 'CUSTOMER'),
      requestId: request.id,
    };
  }
}
