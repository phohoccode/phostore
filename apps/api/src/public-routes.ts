import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  DEFAULT_WEBSITE_MAINTENANCE_MESSAGE,
  DEFAULT_WEBSITE_MAINTENANCE_TITLE,
} from '@sumistore/contracts';
import { PaymentError, PaymentWebhookVerificationError } from '@sumistore/payments';
import type { ApiOptions } from './server.js';
import { sameSecret, telegramUpdateSchema } from './server-shared.js';
export function registerPublicRoutes(app: FastifyInstance, options: ApiOptions) {
  app.get('/api/public/site-maintenance', async (request: FastifyRequest, reply) => {
    reply.header('Cache-Control', 'no-store');
    try {
      const data = options.readWebsiteMaintenance
        ? await options.readWebsiteMaintenance()
        : {
            enabled: false,
            title: DEFAULT_WEBSITE_MAINTENANCE_TITLE,
            message: DEFAULT_WEBSITE_MAINTENANCE_MESSAGE,
            expectedEndAt: null,
            updatedAt: null,
          };
      return { data, requestId: request.id };
    } catch {
      // Fail-open so a transient database blip never accidentally locks out the storefront.
      return {
        data: {
          enabled: false,
          title: DEFAULT_WEBSITE_MAINTENANCE_TITLE,
          message: DEFAULT_WEBSITE_MAINTENANCE_MESSAGE,
          expectedEndAt: null,
          updatedAt: null,
        },
        requestId: request.id,
      };
    }
  });
  app.post('/webhooks/telegram', async (request: FastifyRequest, reply) => {
    if (!options.telegramSecret) {
      return reply.code(503).send({ error: 'telegram_webhook_not_configured' });
    }
    if (!sameSecret(options.telegramSecret, request.headers['x-telegram-bot-api-secret-token'])) {
      return reply.code(401).send({ error: 'telegram_secret_invalid' });
    }
    if (!telegramUpdateSchema.safeParse(request.body).success) {
      return reply.code(400).send({ error: 'invalid_telegram_update' });
    }
    return reply.code(503).send({ error: 'telegram_processing_unavailable' });
  });
  // payOS redirects are informational only. They never confirm payment; the
  // signed webhook remains the sole source of PAID state.
  app.get('/payment/success', async (_request: FastifyRequest, reply) =>
    reply
      .type('text/plain; charset=utf-8')
      .send('Bạn đã quay lại cửa hàng. Hãy mở Bot để kiểm tra trạng thái đơn hàng.'),
  );
  app.get('/payment/cancel', async (_request: FastifyRequest, reply) =>
    reply
      .type('text/plain; charset=utf-8')
      .send(
        'Thanh toán chưa được xác nhận. Hãy kiểm tra trạng thái đơn trong Bot trước khi thanh toán lại.',
      ),
  );
  app.post('/webhooks/payos', async (_request: FastifyRequest, reply) => {
    if (options.payments?.enabled) {
      try {
        return await options.payments.webhook(_request.body);
      } catch (error) {
        const rejected =
          error instanceof PaymentError && error.code === 'INVALID_WEBHOOK_SIGNATURE';
        _request.log.warn(
          {
            requestId: _request.id,
            code: rejected ? 'INVALID_WEBHOOK_SIGNATURE' : 'PAYMENT_WEBHOOK_PROCESSING_FAILED',
            ...(error instanceof PaymentWebhookVerificationError
              ? { verificationStage: error.verificationStage, invalidFields: error.invalidFields }
              : {}),
          },
          'payOS webhook rejected',
        );
        return reply
          .code(rejected ? 400 : 503)
          .send({ error: 'payment_webhook_rejected', requestId: _request.id });
      }
    }
    return reply
      .code(503)
      .send({ error: 'payment_processing_unavailable', requestId: _request.id });
  });
}
