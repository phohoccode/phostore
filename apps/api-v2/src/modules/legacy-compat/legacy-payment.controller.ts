import { Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { paymentRawBody } from '../payments/payment-http.js';
import { LEGACY_RUNTIME } from './legacy-runtime.tokens.js';
import type { LegacyRuntime } from './legacy-runtime.module.js';

@Controller('webhooks')
export class LegacyPaymentWebhookController {
  constructor(@Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime) {}
  @Post('payos')
  @HttpCode(200)
  async payos(@Req() request: FastifyRequest) {
    if (!this.runtime.payments) throw new Error('LEGACY_RUNTIME_DISABLED');
    const raw = paymentRawBody(request);
    if (!raw) throw new Error('PAYMENT_WEBHOOK_BODY_MISSING');
    return this.runtime.payments.webhook(JSON.parse(raw.toString('utf8')));
  }
}

@Controller('payment')
export class LegacyPaymentRedirectController {
  @Get('success') success(@Res() reply: FastifyReply) {
    return reply
      .type('text/plain; charset=utf-8')
      .send('Bạn đã quay lại cửa hàng. Hãy kiểm tra trạng thái thanh toán.');
  }
  @Get('cancel') cancel(@Res() reply: FastifyReply) {
    return reply.type('text/plain; charset=utf-8').send('Thanh toán chưa được xác nhận.');
  }
}
