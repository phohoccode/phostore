import type { LoggerService } from '@nestjs/common';
import pino, { type DestinationStream, type Logger } from 'pino';
import type { ApiV2Config } from '../config/config.js';

export function createV2Logger(config: ApiV2Config, destination?: DestinationStream): Logger {
  const options = {
    level: config.API_V2_LOG_LEVEL,
    base: { service: 'api-v2' },
    redact: {
      paths: [
        'req',
        'res',
        'headers',
        'body',
        'err',
        'error',
        'password',
        'token',
        'apiKey',
        'databaseUrl',
        'DATABASE_URL',
        'API_V2_SUPABASE_ANON_KEY',
        'API_V2_ADMIN_WRITE_DATABASE_URL',
        'API_V2_CHECKOUT_DATABASE_URL',
        'API_V2_CHECKOUT_QUOTE_SECRET',
        'quoteToken',
        'idempotencyKey',
        'rawBody',
        'signature',
        'providerReference',
        'supplierReference',
        'deliveryHash',
        'API_V2_FULFILLMENT_DATABASE_URL',
        'API_V2_FULFILLMENT_EVIDENCE_SECRET',
        'API_V2_FULFILLMENT_ENCRYPTION_KEY',
        'deliveryItems',
        'dispatchToken',
        'API_V2_PAYMENT_DATABASE_URL',
        'API_V2_PAYMENT_WEBHOOK_SECRET',
        'API_V2_PAYOS_CLIENT_ID',
        'ciphertext',
        'deliveredItems',
        '*.authorization',
        '*.cookie',
        '*.password',
        '*.token',
        '*.apiKey',
      ],
      censor: '[REDACTED]',
    },
  };
  return destination ? pino(options, destination) : pino(options);
}

/** Nest's diagnostics can contain exception text. Keep the bridge deliberately metadata-only. */
export class NestV2Logger implements LoggerService {
  constructor(private readonly logger: Logger) {}
  log(_message: unknown, ..._context: unknown[]) {
    this.logger.info({ event: 'nest.runtime' });
  }
  error(_message: unknown, ..._context: unknown[]) {
    this.logger.error({ event: 'nest.runtime_error' });
  }
  warn(_message: unknown, ..._context: unknown[]) {
    this.logger.warn({ event: 'nest.runtime_warning' });
  }
  debug(_message: unknown, ..._context: unknown[]) {
    this.logger.debug({ event: 'nest.runtime_debug' });
  }
  verbose(_message: unknown, ..._context: unknown[]) {
    this.logger.trace({ event: 'nest.runtime_trace' });
  }
  fatal(_message: unknown, ..._context: unknown[]) {
    this.logger.fatal({ event: 'nest.runtime_fatal' });
  }
}
