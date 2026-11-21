import { Controller, Get, Inject, Param, Query, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { CatalogReadService } from './catalog-read.service.js';
import { ZodValidationPipe } from '../../common/pipes/validation.js';
import { emptyQuery } from './catalog-read.model.js';

@Controller('catalog')
export class CatalogReadController {
  constructor(@Inject(CatalogReadService) private readonly catalog: CatalogReadService) {}

  @Get('home')
  async home(
    @Req() request: FastifyRequest,
    @Query(new ZodValidationPipe(emptyQuery)) _query: unknown,
  ) {
    return { data: await this.catalog.home(), requestId: request.id };
  }

  @Get('categories')
  async categories(
    @Req() request: FastifyRequest,
    @Query(new ZodValidationPipe(emptyQuery)) _query: unknown,
  ) {
    return { data: await this.catalog.categories(), requestId: request.id };
  }

  @Get('products')
  async products(@Query() query: unknown, @Req() request: FastifyRequest) {
    return { data: await this.catalog.products(query), requestId: request.id };
  }

  @Get('products/:id')
  async detail(
    @Param() params: { id: string },
    @Req() request: FastifyRequest,
    @Query(new ZodValidationPipe(emptyQuery)) _query: unknown,
  ) {
    return { data: await this.catalog.detail(params.id), requestId: request.id };
  }
}
