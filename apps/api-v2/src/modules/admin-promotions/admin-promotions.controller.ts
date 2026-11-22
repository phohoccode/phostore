import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AdminAuthGuard, AdminRequestIdentity } from '../../common/auth/admin-auth.js';
import { emptyQuery } from '../catalog/catalog-read.model.js';
import { productId } from '../admin-catalog/admin-catalog.model.js';
import { AdminPromotionsReadService } from './admin-promotions-read.service.js';
import { AdminPromotionsWriteService } from './admin-promotions-write.service.js';

@Controller('public/promotions')
export class PublicPromotionsController {
  constructor(@Inject(AdminPromotionsReadService) private readonly reads: AdminPromotionsReadService) {}

  @Get()
  async list(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    if (Object.keys(req.query as object).length) {
      reply.code(400);
      return { error: { code: 'INVALID_QUERY' } };
    }
    try {
      return { data: await this.reads.publicList(), requestId: req.id };
    } catch {
      reply.code(503);
      return { error: { code: 'DISCOUNTS_UNAVAILABLE' }, requestId: req.id };
    }
  }
}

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
    @Param() params: unknown,
    @Query() query: unknown,
    @Req() req: FastifyRequest,
  ) {
    const p = parseId(params);
    ensureEmptyQuery(query);
    return { data: await this.reads.detail(p.id, this.identity.subject(req)), requestId: req.id };
  }
  @Post() async create(
    @Body() body: unknown,
    @Query() query: unknown,
    @Req() req: FastifyRequest,
  ) {
    ensureEmptyQuery(query);
    return {
      data: await this.writes.create(body, this.identity.subject(req), req.id),
      requestId: req.id,
    };
  }
  @Put(':id') async replace(
    @Param() params: unknown,
    @Body() body: unknown,
    @Query() query: unknown,
    @Req() req: FastifyRequest,
  ) {
    const p = parseId(params);
    ensureEmptyQuery(query);
    return {
      data: await this.writes.replace(p.id, body, this.identity.subject(req), req.id),
      requestId: req.id,
    };
  }
  @Patch(':id') async patch(
    @Param() params: unknown,
    @Body() body: unknown,
    @Query() query: unknown,
    @Req() req: FastifyRequest,
  ) {
    const p = parseId(params);
    ensureEmptyQuery(query);
    return {
      data: await this.writes.patch(p.id, body, this.identity.subject(req), req.id),
      requestId: req.id,
    };
  }
  @Delete(':id') async archive(
    @Param() params: unknown,
    @Body() body: unknown,
    @Query() query: unknown,
    @Req() req: FastifyRequest,
  ) {
    const p = parseId(params);
    ensureEmptyQuery(query);
    return {
      data: await this.writes.patch(p.id, body, this.identity.subject(req), req.id, true),
      requestId: req.id,
    };
  }
}

function parseId(value: unknown): { id: string } {
  const parsed = productId.safeParse(value);
  if (!parsed.success) throw new HttpException('INVALID_ID', 400);
  return parsed.data;
}

function ensureEmptyQuery(value: unknown) {
  const parsed = emptyQuery.safeParse(value);
  if (!parsed.success) throw new HttpException('INVALID_QUERY', 400);
}
