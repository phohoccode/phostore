import {
  Controller,
  Get,
  Inject,
  Param,
  Query,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { CustomerAuthGuard, CustomerRequestIdentity } from '../../common/auth/customer-auth.js';
import { CustomerV2Error } from '../../common/filters/http-errors.js';
import { AdminReadService } from './admin-read.service.js';

@Controller('admin')
@UseGuards(AdminAuthGuard)
export class AdminReadController {
  constructor(
    @Inject(AdminReadService) private readonly parity: AdminReadService,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get('overview') overview(@Query() q: unknown, @Req() r: FastifyRequest) {
    return this.wrap(this.parity.overview(q, this.identity.subject(r)), r);
  }
  @Get('overview/revenue-timeline') revenue(@Query() q: unknown, @Req() r: FastifyRequest) {
    return this.wrap(this.parity.revenueTimeline(q, this.identity.subject(r)), r);
  }
  @Get('customers') customers(@Query() q: unknown, @Req() r: FastifyRequest) {
    return this.wrap(this.parity.customers(q, this.identity.subject(r)), r);
  }
  @Get('customers/:id') customer(@Param('id') id: string, @Req() r: FastifyRequest) {
    return this.wrap(this.parity.customerDetail(id, this.identity.subject(r)), r);
  }
  @Get('payments') payments(@Query() q: unknown, @Req() r: FastifyRequest) {
    return this.wrap(this.parity.payments(q, this.identity.subject(r)), r);
  }
  @Get('payments/summary') paymentSummary(@Req() r: FastifyRequest) {
    return this.wrap(this.parity.paymentSummary(this.identity.subject(r)), r);
  }
  @Get('payments/health') paymentHealth(@Req() r: FastifyRequest) {
    return this.wrap(this.parity.paymentHealth(this.identity.subject(r)), r);
  }
  @Get('payments/reconciliation') paymentReconciliation(
    @Query() q: unknown,
    @Req() r: FastifyRequest,
  ) {
    return this.wrap(this.parity.payments(q, this.identity.subject(r), true), r);
  }
  private wrap(data: unknown, request: FastifyRequest) {
    return Promise.resolve(data).then((value) => ({ data: value, requestId: request.id }));
  }
}

@Controller('customer')
@UseGuards(CustomerAuthGuard)
export class CustomerReadController {
  constructor(
    @Inject(AdminReadService) private readonly parity: AdminReadService,
    @Inject(CustomerRequestIdentity) private readonly identity: CustomerRequestIdentity,
  ) {}
  @Get('me') me(@Req() r: FastifyRequest) {
    return this.wrapCustomer(this.parity.customerProfile(this.identity.subject(r)), r);
  }
  @Get('overview') overview(@Req() r: FastifyRequest) {
    return this.wrapCustomer(this.parity.customerOverview(this.identity.subject(r)), r);
  }
  @Get('dashboard') dashboard(@Req() r: FastifyRequest) {
    return this.wrapCustomer(this.parity.customerDashboard(this.identity.subject(r)), r);
  }
  @Get('connections') connections(@Req() r: FastifyRequest) {
    return this.wrapCustomer(this.parity.customerConnections(this.identity.subject(r)), r);
  }
  private wrap(data: unknown, request: FastifyRequest) {
    return Promise.resolve(data).then((value) => ({ data: value, requestId: request.id }));
  }
  private wrapCustomer(data: Promise<unknown>, request: FastifyRequest) {
    return data
      .then((value) => ({ data: value, requestId: request.id }))
      .catch((error: unknown) => {
        if (error instanceof ServiceUnavailableException)
          throw new CustomerV2Error('CUSTOMER_DATA_UNAVAILABLE');
        throw error;
      });
  }
}

