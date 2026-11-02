import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { FulfillmentError, type FulfillmentReadRepository } from '@sumistore/fulfillment';
const query = z
  .object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    status: z
      .enum([
        'NOT_STARTED',
        'QUEUED',
        'PURCHASING',
        'RECONCILING',
        'PURCHASE_FAILED',
        'READY_TO_DELIVER',
        'DELIVERING',
        'DELIVERED',
        'DELIVERY_FAILED',
        'DELIVERY_UNCERTAIN',
      ])
      .optional(),
  })
  .strict();
export function registerFulfillmentRoutes(app: FastifyInstance, repo: FulfillmentReadRepository) {
  app.setErrorHandler((e, req, reply) =>
    reply.code(e instanceof FulfillmentError ? e.statusCode : 500).send({
      error: { code: e instanceof FulfillmentError ? e.code : 'FULFILLMENT_INTERNAL_ERROR' },
      requestId: req.id,
    }),
  );
  app.get('/fulfillment', async (req, reply) => {
    const q = query.safeParse(req.query);
    if (!q.success)
      return reply.code(400).send({ error: { code: 'INVALID_QUERY' }, requestId: req.id });
    return {
      data: await repo.list({
        page: q.data.page,
        limit: q.data.limit,
        ...(q.data.status ? { status: q.data.status } : {}),
      }),
      requestId: req.id,
    };
  });
  app.get('/fulfillment/reconciliation', async (req, reply) => {
    const q = query.omit({ status: true }).safeParse(req.query);
    if (!q.success)
      return reply.code(400).send({ error: { code: 'INVALID_QUERY' }, requestId: req.id });
    return { data: await repo.list({ ...q.data, attentionOnly: true }), requestId: req.id };
  });
  app.get('/fulfillment/health', async (req) => ({ data: await repo.health(), requestId: req.id }));
  app.get('/fulfillment/metrics', async (req) => ({
    data: await repo.metrics(),
    requestId: req.id,
  }));
  app.get('/fulfillment/:id', async (req, reply) => {
    const p = z.object({ id: z.string().uuid() }).safeParse(req.params);
    if (!p.success)
      return reply.code(400).send({ error: { code: 'INVALID_ID' }, requestId: req.id });
    return { data: await repo.detail(p.data.id), requestId: req.id };
  });
}
