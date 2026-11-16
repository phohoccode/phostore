import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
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
  'CANCEL_PENDING',
  'PAYMENT_REVIEW',
  'FAILED',
] as const;
const query = z
  .object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    status: z.enum(statuses).optional(),
    search: z.string().trim().max(200).optional(),
    channel: z.enum(['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN']).optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
    dateField: z.enum(['createdAt', 'paidAt']).default('createdAt'),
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
    if (!parsed.success) return invalidQuery(request, reply, parsed.error.issues);
    const role = request.adminIdentity?.role === 'owner' ? 'owner' : 'admin';
    return {
      data: await engine.list(
        {
          page: parsed.data.page,
          limit: parsed.data.limit,
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
          ...(parsed.data.search ? { search: parsed.data.search } : {}),
          ...(parsed.data.channel ? { channel: parsed.data.channel } : {}),
          ...(parsed.data.from ? { from: parsed.data.from } : {}),
          ...(parsed.data.to ? { to: parsed.data.to } : {}),
          dateField: parsed.data.dateField,
        },
        role,
      ),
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
    if (!parsed.success) return invalidQuery(request, reply, parsed.error.issues);
    const role = request.adminIdentity?.role === 'owner' ? 'owner' : 'admin';
    const page = await engine.list({ ...parsed.data, attentionOnly: true }, role);
    return { data: page, requestId: request.id };
  });
  app.get('/payments/:id', async (request, reply) => {
    const parsed = z.object({ id: z.string().uuid() }).safeParse(request.params);
    if (!parsed.success)
      return reply.code(400).send({ error: { code: 'INVALID_ID' }, requestId: request.id });
    const role = request.adminIdentity?.role === 'owner' ? 'owner' : 'admin';
    return { data: await engine.detail(parsed.data.id, role), requestId: request.id };
  });
}
