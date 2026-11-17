import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  OrderResolutionError,
  safeRefundOperatorText,
  type OrderResolutionService,
} from './order-resolution.js';
import type { AdminOrderResolutionDto } from '@sumistore/contracts';

function forRole(data: AdminOrderResolutionDto, isOwner: boolean) {
  if (isOwner) return data;
  return {
    ...data,
    canReview: false,
    canRecordRefund: false,
    canVerifyRefund: false,
    refundActions:
      data.refundActions &&
      Object.fromEntries(
        Object.entries(data.refundActions).map(([key, value]) => [
          key,
          { ...value, enabled: false, reason: 'OWNER_REQUIRED' },
        ]),
      ),
  };
}

const statuses = [
  'NONE',
  'NEEDS_REVIEW',
  'RECONCILING',
  'SUPPLIER_UNKNOWN',
  'REFUND_REQUESTED',
  'REFUND_REVIEW',
  'REFUND_PENDING_CONFIRMATION',
  'REFUNDED',
  'RESOLVED_DELIVERED',
] as const;
const query = z
  .object({
    status: z.enum(statuses).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    overdue: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .default('false'),
    channel: z.enum(['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN']).optional(),
  })
  .strict();
const params = z.object({ id: z.string().uuid() }).strict();

export function registerOrderResolutionRoutes(
  app: FastifyInstance,
  service: OrderResolutionService,
) {
  app.setErrorHandler((error, request, reply) =>
    reply.code(error instanceof OrderResolutionError ? error.status : 500).send({
      error: {
        code: error instanceof OrderResolutionError ? error.code : 'ORDER_RESOLUTION_FAILED',
      },
      requestId: request.id,
    }),
  );
  app.get('/order-resolutions', async (request, reply) => {
    const parsed = query.safeParse(request.query);
    if (!parsed.success)
      return reply.code(400).send({ error: { code: 'INVALID_QUERY' }, requestId: request.id });
    const data = await service.list(
      parsed.data.status,
      parsed.data.page,
      parsed.data.limit,
      parsed.data.overdue,
      parsed.data.channel,
    );
    return {
      data: {
        ...data,
        items: data.items.map((item) => forRole(item, request.adminIdentity?.role === 'owner')),
      },
      requestId: request.id,
    };
  });
  app.get('/order-resolutions/:id', async (request, reply) => {
    const parsed = params.safeParse(request.params);
    if (!parsed.success)
      return reply.code(400).send({ error: { code: 'INVALID_ID' }, requestId: request.id });
    const data = await service.get(parsed.data.id);
    return data
      ? { data: forRole(data, request.adminIdentity?.role === 'owner'), requestId: request.id }
      : reply.code(404).send({ error: { code: 'ORDER_NOT_FOUND' }, requestId: request.id });
  });
  app.post('/order-resolutions/:id/:action', async (request, reply) => {
    if (request.adminIdentity?.role !== 'owner')
      return reply.code(403).send({ error: { code: 'OWNER_REQUIRED' }, requestId: request.id });
    const parsed = params
      .extend({
        action: z.enum([
          'REVIEW',
          'RECONCILE',
          'PENDING_CONFIRMATION',
          'REFUNDED',
          'REJECTED',
          'RECORD_MANUAL_REFUND',
        ]),
      })
      .safeParse(request.params);
    if (!parsed.success)
      return reply.code(400).send({ error: { code: 'INVALID_ACTION' }, requestId: request.id });
    const body = z
      .object({
        revision: z.number().int().positive(),
        reference: z.string().trim().min(1).max(160).optional(),
        hash: z
          .string()
          .regex(/^[a-f0-9]{64}$/i)
          .optional(),
        reason: z.string().trim().min(3).max(500).refine(safeRefundOperatorText).optional(),
        amountVnd: z.number().int().positive().safe().optional(),
        method: z.literal('BANK_TRANSFER').optional(),
        transferredAt: z.string().datetime().optional(),
        confirmedTransferred: z.boolean().optional(),
      })
      .strict()
      .safeParse(request.body);
    if (!body.success)
      return reply.code(422).send({ error: { code: 'INVALID_BODY' }, requestId: request.id });
    const keys: Record<string, string[]> = {
      REVIEW: ['revision'],
      REFUNDED: ['revision'],
      REJECTED: ['revision', 'reason'],
      RECONCILE: ['revision', 'reference', 'hash', 'reason'],
      PENDING_CONFIRMATION: ['revision', 'reference', 'hash'],
      RECORD_MANUAL_REFUND: [
        'revision',
        'reference',
        'hash',
        'reason',
        'amountVnd',
        'method',
        'transferredAt',
        'confirmedTransferred',
      ],
    };
    if (Object.keys(request.body as object).some((key) => !keys[parsed.data.action]!.includes(key)))
      return reply.code(422).send({ error: { code: 'INVALID_BODY' }, requestId: request.id });
    if (Boolean(body.data.reference) !== Boolean(body.data.hash))
      return reply
        .code(422)
        .send({ error: { code: 'EVIDENCE_PAIR_REQUIRED' }, requestId: request.id });
    if (parsed.data.action === 'REJECTED' && !body.data.reason)
      return reply
        .code(422)
        .send({ error: { code: 'REFUND_REASON_REQUIRED' }, requestId: request.id });
    if (
      parsed.data.action === 'RECORD_MANUAL_REFUND' &&
      (!body.data.reason ||
        body.data.amountVnd == null ||
        body.data.method !== 'BANK_TRANSFER' ||
        !body.data.transferredAt ||
        body.data.confirmedTransferred !== true)
    )
      return reply
        .code(422)
        .send({ error: { code: 'REFUND_MANUAL_EVIDENCE_REQUIRED' }, requestId: request.id });
    return {
      data: await service.ownerAction(
        parsed.data.id,
        parsed.data.action,
        request.adminIdentity.subject,
        body.data.revision,
        body.data.reference && body.data.hash
          ? { reference: body.data.reference, hash: body.data.hash }
          : undefined,
        body.data,
      ),
      requestId: request.id,
    };
  });
}
