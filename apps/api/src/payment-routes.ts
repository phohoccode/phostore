import type { FastifyInstance } from 'fastify';
import type { PaymentEngine } from '@sumistore/payments';
import { PaymentError } from '@sumistore/payments';
import { z } from 'zod';
const statuses = [
  'CREATE_PENDING',
  'CREATE_UNKNOWN',
  'PENDING',
  'PAID',
  'EXPIRED',
  'CANCELED',
  'PAYMENT_REVIEW',
  'FAILED',
] as const;
const query = z
  .object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    status: z.enum(statuses).optional(),
  })
  .strict();
export function registerPaymentRoutes(app: FastifyInstance, engine: PaymentEngine) {
  app.setErrorHandler((error, request, reply) => {
    const payment = error instanceof PaymentError;
    reply.code(payment ? error.statusCode : 500).send({
      error: { code: payment ? error.code : 'PAYMENT_INTERNAL_ERROR' },
      requestId: request.id,
    });
  });
  app.get('/payments', async (request, reply) => {
    const parsed = query.safeParse(request.query);
    if (!parsed.success)
      return reply.code(400).send({ error: { code: 'INVALID_QUERY' }, requestId: request.id });
    return {
      data: await engine.list({
        page: parsed.data.page,
        limit: parsed.data.limit,
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
      }),
      requestId: request.id,
    };
  });
  app.get('/payments/summary', async (request) => ({
    data: await engine.metrics(),
    requestId: request.id,
  }));
  app.get('/payments/health', async (request) => ({
    data: await engine.health(),
    requestId: request.id,
  }));
  app.get('/payments/reconciliation', async (request, reply) => {
    const parsed = query.omit({ status: true }).safeParse(request.query);
    if (!parsed.success)
      return reply.code(400).send({ error: { code: 'INVALID_QUERY' }, requestId: request.id });
    const page = await engine.list({ ...parsed.data, status: 'PAYMENT_REVIEW' });
    return { data: page, requestId: request.id };
  });
  app.get('/payments/:id', async (request, reply) => {
    const parsed = z.object({ id: z.string().uuid() }).safeParse(request.params);
    if (!parsed.success)
      return reply.code(400).send({ error: { code: 'INVALID_ID' }, requestId: request.id });
    return { data: await engine.detail(parsed.data.id), requestId: request.id };
  });
}
