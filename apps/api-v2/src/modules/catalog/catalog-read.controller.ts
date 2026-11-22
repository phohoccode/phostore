import { Controller, Get, Inject, Param, Query, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { CatalogReadService } from './catalog-read.service.js';
import { CatalogTrafficService } from './catalog-traffic.service.js';
import { ZodValidationPipe } from '../../common/pipes/validation.js';
import { emptyQuery } from './catalog-read.model.js';

@Controller('catalog')
export class CatalogReadController {
  constructor(
    @Inject(CatalogReadService) private readonly catalog: CatalogReadService,
    @Inject(CatalogTrafficService) private readonly traffic: CatalogTrafficService,
  ) {}

  private async read<T>(
    request: FastifyRequest,
    reply: FastifyReply,
    cacheable: boolean,
    task: () => Promise<T>,
  ) {
    const lease = await this.traffic.claim(request.ip);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      void this.traffic.release(lease);
    };
    reply.raw.once('finish', release);
    reply.raw.once('close', release);
    try {
      const data = await task();
      reply.header(
        'cache-control',
        cacheable ? 'public, max-age=30, stale-while-revalidate=60' : 'no-store',
      );
      return { data, requestId: request.id };
    } catch (error) {
      release();
      throw error;
    }
  }

  @Get('home')
  async home(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Query(new ZodValidationPipe(emptyQuery)) _query: unknown,
  ) {
    return this.read(request, reply, false, () => this.catalog.home());
  }

  @Get('categories')
  async categories(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Query(new ZodValidationPipe(emptyQuery)) _query: unknown,
  ) {
    return this.read(request, reply, true, () => this.catalog.categories());
  }

  @Get('products')
  async products(
    @Query() query: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return this.read(request, reply, false, () => this.catalog.products(query));
  }

  @Get('products/:id')
  async detail(
    @Param() params: { id: string },
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
    @Query(new ZodValidationPipe(emptyQuery)) _query: unknown,
  ) {
    return this.read(request, reply, false, () => this.catalog.detail(params.id));
  }
}
