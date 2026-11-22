import { BadRequestException, Body, Controller, Header, Headers, HttpCode, Inject, Post, Req, UseGuards } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { TelegramService } from './telegram.service.js';
import { CustomerAuthGuard, CustomerRequestIdentity } from '../../common/auth/customer-auth.js';
import { TelegramLinkService } from './telegram-link.service.js';

@Controller('webhooks/telegram')
export class TelegramController {
  constructor(@Inject(TelegramService) private readonly telegram: TelegramService) {}
  @Post()
  @HttpCode(200)
  receive(
    @Headers('x-telegram-bot-api-secret-token') secret: string | undefined,
    @Body() body: unknown,
    @Req() request: FastifyRequest,
  ) {
    return this.telegram.receive(secret, body).then((data) => ({ data, requestId: request.id }));
  }
}

@Controller('customer/auth/telegram')
@UseGuards(CustomerAuthGuard)
export class TelegramLinkController {
  constructor(
    @Inject(TelegramLinkService) private readonly linking: TelegramLinkService,
    @Inject(CustomerRequestIdentity) private readonly identity: CustomerRequestIdentity,
  ) {}

  @Post('link')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store, private')
  async create(@Body() body: unknown, @Req() req: FastifyRequest) {
    if (body !== undefined && (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length))
      throw new BadRequestException('INVALID_REQUEST');
    return { data: await this.linking.create(this.identity.subject(req)), requestId: req.id };
  }
}
