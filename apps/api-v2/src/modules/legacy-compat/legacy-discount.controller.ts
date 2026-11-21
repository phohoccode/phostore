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
import { LEGACY_RUNTIME } from './legacy-runtime.tokens.js';
import type { LegacyRuntime } from './legacy-runtime.module.js';

@Controller('admin/discount-codes')
@UseGuards(AdminAuthGuard)
export class LegacyDiscountController {
  constructor(
    @Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  @Get() async list(@Query() q: Record<string, string>, @Req() request: FastifyRequest) {
    if (!this.runtime.discounts) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await this.runtime.discounts.list({
        page: Number(q.page ?? 1),
        limit: Number(q.limit ?? 20),
        ...(q.visibility ? { visibility: q.visibility as never } : {}),
        ...(q.active ? { active: q.active } : {}),
      } as never),
      requestId: request.id,
    };
  }
  @Get(':id') async detail(@Param('id') id: string, @Req() request: FastifyRequest) {
    if (!this.runtime.discounts) throw new Error('LEGACY_RUNTIME_DISABLED');
    return { data: await this.runtime.discounts.detail(id), requestId: request.id };
  }
  @Post() async create(@Body() body: unknown, @Req() request: FastifyRequest) {
    if (!this.runtime.discounts) throw new Error('LEGACY_RUNTIME_DISABLED');
    return {
      data: await this.runtime.discounts.save(body as never, this.identity.subject(request)),
      requestId: request.id,
    };
  }
  @Put(':id') async replace(
    @Param('id') id: string,
    @Body() body: { revision?: number },
    @Req() request: FastifyRequest,
  ) {
    if (!this.runtime.discounts || !Number.isSafeInteger(body.revision))
      throw new Error('INVALID_DISCOUNT');
    const revision = body.revision as number;
    return {
      data: await this.runtime.discounts.save(
        body as never,
        this.identity.subject(request),
        id,
        revision,
      ),
      requestId: request.id,
    };
  }
  @Patch(':id') async patch(
    @Param('id') id: string,
    @Body() body: { revision?: number; isActive?: boolean; visibility?: 'PUBLIC' | 'PRIVATE' },
    @Req() request: FastifyRequest,
  ) {
    if (!this.runtime.discounts || !Number.isSafeInteger(body.revision))
      throw new Error('INVALID_DISCOUNT');
    const revision = body.revision as number;
    return {
      data: await this.runtime.discounts.patch(
        id,
        { revision, isActive: body.isActive, visibility: body.visibility },
        this.identity.subject(request),
      ),
      requestId: request.id,
    };
  }
  @Delete(':id') async archive(
    @Param('id') id: string,
    @Body() body: { revision?: number },
    @Req() request: FastifyRequest,
  ) {
    if (!this.runtime.discounts || !Number.isSafeInteger(body.revision))
      throw new Error('INVALID_DISCOUNT');
    const revision = body.revision as number;
    return {
      data: await this.runtime.discounts.patch(
        id,
        { revision, isActive: false },
        this.identity.subject(request),
      ),
      requestId: request.id,
    };
  }
}

@Controller('public/promotions')
export class LegacyPublicDiscountController {
  constructor(@Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime) {}
  @Get() async list(@Req() request: FastifyRequest) {
    if (!this.runtime.discounts) throw new Error('LEGACY_RUNTIME_DISABLED');
    return { data: await this.runtime.discounts.publicList(), requestId: request.id };
  }
}
