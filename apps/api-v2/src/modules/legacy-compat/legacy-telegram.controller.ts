import { Body, Controller, Inject, Post, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { LEGACY_RUNTIME } from './legacy-runtime.tokens.js';
import type { LegacyRuntime } from './legacy-runtime.module.js';

const telegramUpdateSchema = z.object({ update_id: z.number().int().nonnegative() }).passthrough();

function sameSecret(expected: string | null, supplied: unknown) {
  const a = Buffer.from(expected ?? '');
  const b = Buffer.from(typeof supplied === 'string' ? supplied : '');
  return Boolean(expected) && a.length === b.length && timingSafeEqual(a, b);
}

@Controller('webhooks/telegram')
export class LegacyTelegramController {
  constructor(@Inject(LEGACY_RUNTIME) private readonly runtime: LegacyRuntime) {}
  @Post()
  async receive(@Body() body: unknown, @Req() request: FastifyRequest) {
    if (!this.runtime.telegram || !this.runtime.telegramSecret)
      throw new Error('LEGACY_RUNTIME_DISABLED');
    const supplied = request.headers['x-telegram-bot-api-secret-token'];
    if (!sameSecret(this.runtime.telegramSecret, supplied))
      throw new Error('TELEGRAM_SECRET_INVALID');
    if (!telegramUpdateSchema.safeParse(body).success) throw new Error('INVALID_TELEGRAM_UPDATE');
    await this.runtime.telegram.bot.handleUpdate(body as never);
    return { accepted: true, requestId: request.id };
  }
}
