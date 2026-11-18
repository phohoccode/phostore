import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { DiscountService, PaymentError, discountInputSchema } from '@sumistore/payments';
const params = z.object({ id: z.string().uuid() });
const revision = z.number().int().positive().max(2147483646);
function fail(e: unknown, request: FastifyRequest, reply: FastifyReply) {
  return reply
    .code(e instanceof PaymentError ? e.statusCode : 503)
    .send({
      error: { code: e instanceof PaymentError ? e.code : 'DISCOUNTS_UNAVAILABLE' },
      requestId: request.id,
    });
}
export function registerPublicDiscountRoutes(app: FastifyInstance, service: DiscountService) {
  app.get('/public/promotions', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    if (Object.keys(request.query as object).length)
      return reply.code(400).send({ error: { code: 'INVALID_QUERY' } });
    try {
      return { data: { items: await service.publicList() }, requestId: request.id };
    } catch (e) {
      return fail(e, request, reply);
    }
  });
}
export function registerAdminDiscountRoutes(app: FastifyInstance, service: DiscountService) {
  app.addHook('onRequest', async (_req, reply) => {
    reply.header('Cache-Control', 'no-store, private');
  });
  app.get('/discount-codes', async (request, reply) => {
    const q = z
      .object({
        page: z.coerce.number().int().min(1).max(100000).optional(),
        limit: z.coerce.number().int().min(1).max(100).optional(),
        visibility: z.enum(['PUBLIC', 'PRIVATE']).optional(),
        active: z.enum(['true', 'false']).optional(),
      })
      .strict()
      .safeParse(request.query);
    if (!q.success) return fail(new PaymentError('INVALID_QUERY', 400), request, reply);
    try {
      return { data: await service.list(q.data), requestId: request.id };
    } catch (e) {
      return fail(e, request, reply);
    }
  });
  app.get('/discount-codes/:id', async (request, reply) => {
    const p = params.safeParse(request.params);
    if (!p.success) return fail(new PaymentError('INVALID_ID', 400), request, reply);
    try {
      return { data: await service.detail(p.data.id), requestId: request.id };
    } catch (e) {
      return fail(e, request, reply);
    }
  });
  app.post('/discount-codes', async (request, reply) => {
    const b = discountInputSchema.safeParse(request.body);
    if (!b.success) return fail(new PaymentError('INVALID_DISCOUNT', 400), request, reply);
    try {
      return reply
        .code(201)
        .send({
          data: await service.save(b.data, request.adminIdentity!.subject),
          requestId: request.id,
        });
    } catch (e) {
      return fail(e, request, reply);
    }
  });
  app.put('/discount-codes/:id', async (request, reply) => {
    const p = params.safeParse(request.params);
    const b = z.object({ revision, rules: discountInputSchema }).strict().safeParse(request.body);
    if (!p.success || !b.success)
      return fail(new PaymentError('INVALID_DISCOUNT', 400), request, reply);
    try {
      return {
        data: await service.save(
          b.data.rules,
          request.adminIdentity!.subject,
          p.data.id,
          b.data.revision,
        ),
        requestId: request.id,
      };
    } catch (e) {
      return fail(e, request, reply);
    }
  });
  app.patch('/discount-codes/:id', async (request, reply) => {
    const p = params.safeParse(request.params);
    const b = z
      .object({
        revision,
        isActive: z.boolean().optional(),
        visibility: z.enum(['PUBLIC', 'PRIVATE']).optional(),
      })
      .strict()
      .refine((v) => v.isActive !== undefined || v.visibility !== undefined)
      .safeParse(request.body);
    if (!p.success || !b.success)
      return fail(new PaymentError('INVALID_DISCOUNT', 400), request, reply);
    try {
      return {
        data: await service.patch(p.data.id, b.data, request.adminIdentity!.subject),
        requestId: request.id,
      };
    } catch (e) {
      return fail(e, request, reply);
    }
  });
}
