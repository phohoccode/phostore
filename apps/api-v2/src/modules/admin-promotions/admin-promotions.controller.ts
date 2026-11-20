import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { ZodValidationPipe } from '../../common/pipes/validation.js';
import { emptyQuery } from '../catalog/catalog-read.model.js';
import { productId } from '../admin-catalog/admin-catalog.model.js';
import { AdminPromotionsReadService } from './admin-promotions-read.service.js';
import { AdminPromotionsWriteService } from './admin-promotions-write.service.js';

@Controller('admin/discount-codes')
@UseGuards(AdminAuthGuard)
export class AdminPromotionsController {
  constructor(
    @Inject(AdminPromotionsReadService) private readonly reads: AdminPromotionsReadService,
    @Inject(AdminPromotionsWriteService) private readonly writes: AdminPromotionsWriteService,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get() async list(@Query() query: unknown, @Req() req: FastifyRequest) {
    return { data: await this.reads.list(query, this.identity.subject(req)), requestId: req.id };
  }
  @Get(':id') async detail(
    @Param(new ZodValidationPipe(productId)) p: { id: string },
    @Query(new ZodValidationPipe(emptyQuery)) _q: unknown,
    @Req() req: FastifyRequest,
  ) {
    return { data: await this.reads.detail(p.id, this.identity.subject(req)), requestId: req.id };
  }
  @Post() async create(
    @Body() body: unknown,
    @Query(new ZodValidationPipe(emptyQuery)) _q: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.writes.create(body, this.identity.subject(req), req.id),
      requestId: req.id,
    };
  }
  @Put(':id') async replace(
    @Param(new ZodValidationPipe(productId)) p: { id: string },
    @Body() body: unknown,
    @Query(new ZodValidationPipe(emptyQuery)) _q: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.writes.replace(p.id, body, this.identity.subject(req), req.id),
      requestId: req.id,
    };
  }
  @Patch(':id') async patch(
    @Param(new ZodValidationPipe(productId)) p: { id: string },
    @Body() body: unknown,
    @Query(new ZodValidationPipe(emptyQuery)) _q: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.writes.patch(p.id, body, this.identity.subject(req), req.id),
      requestId: req.id,
    };
  }
  @Delete(':id') async archive(
    @Param(new ZodValidationPipe(productId)) p: { id: string },
    @Body() body: unknown,
    @Query(new ZodValidationPipe(emptyQuery)) _q: unknown,
    @Req() req: FastifyRequest,
  ) {
    return {
      data: await this.writes.patch(p.id, body, this.identity.subject(req), req.id, true),
      requestId: req.id,
    };
  }
}
