import { Body, Controller, Get, Inject, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { SupplierOperationsService } from './supplier-operations.service.js';

@Controller('admin')
@UseGuards(AdminAuthGuard)
export class SupplierOperationsController {
  constructor(
    @Inject(SupplierOperationsService) private readonly service: SupplierOperationsService,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get('suppliers/canboso/:endpoint') canboso(
    @Param('endpoint') endpoint: string,
    @Query() query: unknown,
    @Req() req: FastifyRequest,
  ) {
    return this.service
      .snapshot('canboso', endpoint, query, this.identity.subject(req))
      .then((data) => ({ data: { snapshot: data }, requestId: req.id }));
  }
  @Post('suppliers/canboso/refresh') canbosoRefresh(
    @Body() body: unknown,
    @Req() req: FastifyRequest,
  ) {
    return this.service
      .refresh(body, 'canboso', this.identity.subject(req))
      .then((snapshot) => ({ data: { snapshot }, requestId: req.id }));
  }
  @Get('suppliers/vuavia/status') vuaviaStatus(@Req() req: FastifyRequest) {
    return this.service
      .status('vuavia', this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Get('suppliers/vuavia/balance') vuaviaBalance(@Req() req: FastifyRequest) {
    return this.service
      .snapshot('vuavia', 'balance', {}, this.identity.subject(req))
      .then((data) => ({ data: { snapshot: data }, requestId: req.id }));
  }
  @Get('suppliers/vuavia/products') vuaviaProducts(
    @Query() query: unknown,
    @Req() req: FastifyRequest,
  ) {
    return this.service
      .vuaviaProducts(query, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Get('suppliers/vuavia/orders') vuaviaOrders(
    @Query() query: unknown,
    @Req() req: FastifyRequest,
  ) {
    return this.service
      .vuaviaOrders(query, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Get('suppliers/vuavia/orders/:id') vuaviaOrder(
    @Param('id') id: string,
    @Req() req: FastifyRequest,
  ) {
    return this.service
      .vuaviaOrder(id, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Get('suppliers/vuavia/reconciliation') vuaviaReconciliation(
    @Query() query: unknown,
    @Req() req: FastifyRequest,
  ) {
    return this.service
      .reconciliation(query, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Post('suppliers/vuavia/refresh') vuaviaRefresh(
    @Body() body: unknown,
    @Req() req: FastifyRequest,
  ) {
    return this.service
      .refresh(body, 'vuavia', this.identity.subject(req))
      .then((snapshot) => ({ data: { snapshot }, requestId: req.id }));
  }
  @Get('catalog/suppliers/:supplierId/sales') salesStatus(
    @Param('supplierId') supplierId: string,
    @Req() req: FastifyRequest,
  ) {
    return this.service
      .salesStatus(supplierId, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Post('catalog/suppliers/:supplierId/sales') sales(
    @Param('supplierId') supplierId: string,
    @Body() body: unknown,
    @Req() req: FastifyRequest,
  ) {
    return this.service
      .sales(supplierId, body, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
  @Post('catalog/suppliers/:supplierId/sync') sync(
    @Param('supplierId') supplierId: string,
    @Req() req: FastifyRequest,
  ) {
    return this.service
      .syncSupplier(supplierId, this.identity.subject(req))
      .then((data) => ({ data, requestId: req.id }));
  }
}
