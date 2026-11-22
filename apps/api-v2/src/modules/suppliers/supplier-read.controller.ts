import {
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
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { ZodValidationPipe } from '../../common/pipes/validation.js';
import { emptyQuery } from '../catalog/catalog-read.model.js';
import { SupplierReadService } from './supplier-read.service.js';

@Controller('admin/suppliers')
@UseGuards(AdminAuthGuard)
export class SupplierReadController {
  constructor(
    @Inject(SupplierReadService) private readonly suppliers: SupplierReadService,
    @Inject(AdminRequestIdentity) private readonly auth: AdminRequestIdentity,
  ) {}
  @Get(':supplierId/health')
  async health(@Param() params: { supplierId: string }, @Req() request: FastifyRequest) {
    return {
      data: await this.suppliers.health(params.supplierId, this.auth.subject(request)),
      requestId: request.id,
    };
  }
  @Get()
  async list(@Query() query: unknown, @Req() request: FastifyRequest) {
    return {
      data: await this.suppliers.list(query, this.auth.subject(request)),
      requestId: request.id,
    };
  }
  @Get(':supplierId/wallet')
  async wallet(
    @Param() params: { supplierId: string },
    @Req() request: FastifyRequest,
    @Query(new ZodValidationPipe(emptyQuery)) _query: unknown,
  ) {
    return {
      data: await this.suppliers.wallet(params.supplierId, this.auth.subject(request)),
      requestId: request.id,
    };
  }
}

@Controller('admin/supplier/wallet')
@UseGuards(AdminAuthGuard)
export class AdminSupplierWalletController {
  constructor(
    @Inject(SupplierReadService) private readonly suppliers: SupplierReadService,
    @Inject(AdminRequestIdentity) private readonly auth: AdminRequestIdentity,
  ) {}
  @Get()
  async wallet(@Req() request: FastifyRequest) {
    return {
      data: await this.suppliers.sumistoreWallet(this.auth.subject(request)),
      requestId: request.id,
    };
  }
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() request: FastifyRequest) {
    return {
      data: await this.suppliers.refreshWallet(this.auth.subject(request)),
      requestId: request.id,
    };
  }
}
