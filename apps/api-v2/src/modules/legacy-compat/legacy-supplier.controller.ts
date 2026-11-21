import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { LEGACY_RUNTIME } from './legacy-runtime.tokens.js';
import type { LegacyRuntime } from './legacy-runtime.module.js';

@Controller('admin/catalog/suppliers')
@UseGuards(AdminAuthGuard)
export class LegacySupplierController {
  constructor(
    @Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Post(':supplierId/sync')
  async sync(@Param('supplierId') supplierId: string, @Req() request: FastifyRequest) {
    const catalog = this.runtime.catalog;
    if (!this.runtime.enabled || !catalog) throw new Error('LEGACY_RUNTIME_DISABLED');
    const actor = this.identity.subject(request);
    if (supplierId === 'sumistore') {
      if (!catalog.sync) throw new Error('SUPPLIER_CONFIG_OR_CONSENT_MISSING');
      return {
        data: {
          supplierId,
          mode: 'RUN',
          id: await catalog.sync.start({ kind: 'FULL' }, actor),
          status: 'RUNNING',
        },
        requestId: request.id,
      };
    }
    if (supplierId === 'canboso')
      return {
        data: {
          supplierId,
          mode: 'SNAPSHOT',
          snapshot: await catalog.canbosoRead.refresh('products'),
        },
        requestId: request.id,
      };
    if (supplierId === 'vuavia')
      return {
        data: {
          supplierId,
          mode: 'SNAPSHOT',
          snapshot: await catalog.vuaviaRead.refresh('products', actor),
        },
        requestId: request.id,
      };
    throw new Error('SUPPLIER_NOT_SUPPORTED');
  }
  @Post(':supplierId/sales')
  async sales(
    @Param('supplierId') supplierId: string,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    const catalog = this.runtime.catalog;
    if (!this.runtime.enabled || !catalog) throw new Error('LEGACY_RUNTIME_DISABLED');
    const actor = this.identity.subject(request);
    const input = body as { action?: 'enable' | 'disable'; approval?: unknown };
    if (input.action !== 'enable' && input.action !== 'disable')
      throw new Error('INVALID_SALES_ACTION');
    const control = catalog.supplierSales;
    if (!control.supports(supplierId)) throw new Error('SUPPLIER_SALES_CONTROL_UNAVAILABLE');
    const data =
      input.action === 'enable'
        ? await control.enable(supplierId, actor, input.approval as never)
        : await control.disable(supplierId, actor);
    return { data, requestId: request.id };
  }
}

@Controller('admin/suppliers')
@UseGuards(AdminAuthGuard)
export class LegacySupplierReadController {
  constructor(@Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime) {}
  @Get()
  async list(@Req() request: FastifyRequest) {
    if (!this.runtime.catalog) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await this.runtime.catalog.repository.knownSupplierIds(),
      requestId: request.id,
    };
  }
  @Get(':supplierId/health')
  async health(@Param('supplierId') supplierId: string, @Req() request: FastifyRequest) {
    if (!this.runtime.catalog) throw new Error('LEGACY_RUNTIME_DISABLED');
    const source = this.runtime.catalog.supplierRegistry.catalog(supplierId as never);
    return {
      data: { supplierId, configured: true, balanceVnd: await source.balance() },
      requestId: request.id,
    };
  }
}

@Controller('admin/supplier')
@UseGuards(AdminAuthGuard)
export class LegacyWalletController {
  constructor(
    @Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get('wallet')
  async wallet(@Req() request: FastifyRequest) {
    if (!this.runtime.catalog) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: {
        ...(await this.runtime.catalog.repository.wallet()),
        configured: !!this.runtime.catalog.sync,
      },
      requestId: request.id,
    };
  }
  @Post('wallet/refresh')
  async refresh(@Req() request: FastifyRequest) {
    if (!this.runtime.catalog?.sync) throw new Error('SUPPLIER_CONFIG_OR_CONSENT_MISSING');
    await this.runtime.catalog.sync.refreshBalance(this.identity.subject(request));
    return {
      data: { ...(await this.runtime.catalog.repository.wallet()), configured: true },
      requestId: request.id,
    };
  }
}
