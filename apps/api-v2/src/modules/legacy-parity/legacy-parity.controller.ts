import { Controller, Get, Inject, Param, Query, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { CustomerAuthGuard, CustomerRequestIdentity } from '../../common/auth/customer-auth.js';
import { LegacyParityService } from './legacy-parity.service.js';

@Controller('admin')
@UseGuards(AdminAuthGuard)
export class LegacyAdminParityController {
  constructor(
    @Inject(LegacyParityService) private readonly parity: LegacyParityService,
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
    return this.wrap(this.parity.payments(q, this.identity.subject(r)), r);
  }
  @Get('fulfillment') fulfillment(@Query() q: unknown, @Req() r: FastifyRequest) {
    return this.wrap(this.parity.fulfillment(q, this.identity.subject(r)), r);
  }
  @Get('fulfillment/reconciliation') fulfillmentReconciliation(
    @Query() q: unknown,
    @Req() r: FastifyRequest,
  ) {
    return this.wrap(this.parity.fulfillment(q, this.identity.subject(r)), r);
  }
  @Get('fulfillment/health') fulfillmentHealth(@Req() r: FastifyRequest) {
    return this.wrap(this.parity.fulfillmentHealth(this.identity.subject(r)), r);
  }
  @Get('fulfillment/metrics') fulfillmentMetrics(@Req() r: FastifyRequest) {
    return this.wrap(this.parity.fulfillmentMetrics(this.identity.subject(r)), r);
  }
  private wrap(data: unknown, request: FastifyRequest) {
    return Promise.resolve(data).then((value) => ({ data: value, requestId: request.id }));
  }
}

@Controller('customer')
@UseGuards(CustomerAuthGuard)
export class LegacyCustomerParityController {
  constructor(
    @Inject(LegacyParityService) private readonly parity: LegacyParityService,
    @Inject(CustomerRequestIdentity) private readonly identity: CustomerRequestIdentity,
  ) {}
  @Get('me') me(@Req() r: FastifyRequest) {
    return this.wrap(this.parity.customerProfile(this.identity.subject(r)), r);
  }
  @Get('overview') overview(@Req() r: FastifyRequest) {
    return this.wrap(this.parity.customerOverview(this.identity.subject(r)), r);
  }
  @Get('dashboard') dashboard(@Req() r: FastifyRequest) {
    const subject = this.identity.subject(r);
    return Promise.all([
      this.parity.customerProfile(subject),
      this.parity.customerOverview(subject),
    ]).then(([profile, overview]) => ({ data: { profile, overview }, requestId: r.id }));
  }
  @Get('connections') connections(@Req() r: FastifyRequest) {
    return this.wrap(this.parity.customerConnections(this.identity.subject(r)), r);
  }
  private wrap(data: unknown, request: FastifyRequest) {
    return Promise.resolve(data).then((value) => ({ data: value, requestId: request.id }));
  }
}

@Controller('public')
export class LegacyPublicParityController {
  constructor(@Inject(LegacyParityService) private readonly parity: LegacyParityService) {}
  @Get('promotions') promotions(@Req() r: FastifyRequest) {
    return this.parity.publicPromotions().then((data) => ({ data, requestId: r.id }));
  }
  @Get('announcements') announcements(@Req() r: FastifyRequest) {
    return this.parity.publicAnnouncements().then((data) => ({ data, requestId: r.id }));
  }
}
