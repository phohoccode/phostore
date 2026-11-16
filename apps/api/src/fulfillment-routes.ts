import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { FulfillmentError, type FulfillmentReadRepository } from '@sumistore/fulfillment';
const query = z
  .object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    search: z.string().trim().max(200).optional(),
    channel: z.enum(['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN']).optional(),
    status: z
      .enum([
        'UNKNOWN',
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

function invalidQuery(request: FastifyRequest, reply: FastifyReply, issues: z.ZodIssue[]) {
  request.log.warn(
    {
      event: 'invalid_admin_query',
      requestId: request.id,
      route: request.routeOptions.url,
      queryKeys: Object.keys(request.query as Record<string, unknown>).sort(),
      issues: issues.map((issue) => ({
        path: issue.path.map(String),
        code: issue.code,
        message: issue.message,
      })),
    },
    'admin query rejected',
  );
  return reply.code(400).send({ error: { code: 'INVALID_QUERY' }, requestId: request.id });
}
export function registerFulfillmentRoutes(app: FastifyInstance, repo: FulfillmentReadRepository) {
  app.setErrorHandler((e, req, reply) =>
    reply.code(e instanceof FulfillmentError ? e.statusCode : 500).send({
      error: { code: e instanceof FulfillmentError ? e.code : 'FULFILLMENT_INTERNAL_ERROR' },
      requestId: req.id,
    }),
  );
  app.get('/fulfillment', async (req, reply) => {
    const q = query.safeParse(req.query);
    if (!q.success) return invalidQuery(req, reply, q.error.issues);
    const role = req.adminIdentity?.role === 'owner' ? 'owner' : 'admin';
    return {
      data: await repo.list(
        {
          page: q.data.page,
          limit: q.data.limit,
          ...(q.data.status ? { status: q.data.status } : {}),
          ...(q.data.search ? { search: q.data.search } : {}),
          ...(q.data.channel ? { channel: q.data.channel } : {}),
        },
        role,
      ),
      requestId: req.id,
    };
  });
  app.get('/fulfillment/reconciliation', async (req, reply) => {
    const q = query.omit({ status: true }).safeParse(req.query);
    if (!q.success) return invalidQuery(req, reply, q.error.issues);
    const role = req.adminIdentity?.role === 'owner' ? 'owner' : 'admin';
    return {
      data: await repo.list(
        {
          page: q.data.page,
          limit: q.data.limit,
          attentionOnly: true,
          ...(q.data.search ? { search: q.data.search } : {}),
          ...(q.data.channel ? { channel: q.data.channel } : {}),
        },
        role,
      ),
      requestId: req.id,
    };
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
    const role = req.adminIdentity?.role === 'owner' ? 'owner' : 'admin';
    return { data: await repo.detail(p.data.id, role), requestId: req.id };
  });
  for (const action of ['retry-delivery', 'manual-review'] as const) {
    app.post(`/fulfillment/:id/${action}`, async (req, reply) => {
      const p = z.object({ id: z.string().uuid() }).safeParse(req.params);
      if (!p.success)
        return reply.code(400).send({ error: { code: 'INVALID_ID' }, requestId: req.id });
      if (req.adminIdentity?.role !== 'owner')
        return reply.code(403).send({ error: { code: 'OWNER_REQUIRED' }, requestId: req.id });
      // Never accept keys, recipient overrides, supplier references or retry-purchase.
      if (req.body !== undefined && !z.object({}).strict().safeParse(req.body).success)
        return reply.code(400).send({ error: { code: 'INVALID_BODY' }, requestId: req.id });
      const data =
        action === 'retry-delivery'
          ? await repo.retryDelivery(p.data.id, req.adminIdentity.subject)
          : await repo.manualReview(p.data.id, req.adminIdentity.subject);
      return { data, requestId: req.id };
    });
  }
}
