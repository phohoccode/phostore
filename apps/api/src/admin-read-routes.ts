import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  ADMIN_ORDER_FILTER_STATUSES,
  SUPPLIER_SYNC_INTERVAL_SECONDS,
  type AdminSettingsDto,
  type AdminSettingsPatch,
} from '@sumistore/contracts';
import {
  AdminReadRepository,
  type AdminCustomerQuery,
  type AdminOrderQuery,
} from './admin-read-model.js';

const date = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), 'invalid ISO timestamp');
const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(200).optional(),
  from: date.optional(),
  to: date.optional(),
});
const orderQuery = pageQuery
  .extend({
    status: z.enum(ADMIN_ORDER_FILTER_STATUSES).optional(),
    channel: z.enum(['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN']).optional(),
    dateField: z.enum(['createdAt', 'paidAt']).default('createdAt'),
    publicCode: z.string().trim().min(1).max(200).optional(),
    sort: z.enum(['createdAt', 'amountVnd']).optional(),
    direction: z.enum(['asc', 'desc']).optional(),
  })
  .strict();
const customerQuery = pageQuery
  .extend({
    channel: z.enum(['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN']).optional(),
  })
  .strict();
const overviewQuery = z.object({ from: date.optional(), to: date.optional() }).strict();
const idQuery = z.object({ id: z.string().uuid() });

function todayRange(): { from: string; to: string } {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(now).map((part) => [part.type, part.value]),
  );
  const from = new Date(`${parts.year}-${parts.month}-${parts.day}T00:00:00+07:00`);
  return { from: from.toISOString(), to: new Date(from.getTime() + 86_400_000).toISOString() };
}
function range(input: { from?: string | undefined; to?: string | undefined }): {
  from: string;
  to: string;
} {
  const fallback = todayRange();
  const from = input.from ?? fallback.from;
  const to = input.to ?? fallback.to;
  const fromDate = new Date(from);
  const toDate = new Date(to);
  if (!(fromDate < toDate) || toDate.getTime() - fromDate.getTime() > 366 * 86_400_000)
    throw new Error('INVALID_DATE_RANGE');
  return { from: fromDate.toISOString(), to: toDate.toISOString() };
}

export type AdminReadRouteOptions = {
  repository?: AdminReadRepository | undefined;
  settings?: (() => AdminSettingsDto | Promise<AdminSettingsDto>) | undefined;
  updateSettings?:
    ((patch: AdminSettingsPatch, subject: string) => Promise<AdminSettingsDto>) | undefined;
};

function unavailable(
  reply: { code: (status: number) => { send: (body: unknown) => unknown } },
  requestId: string,
) {
  return reply.code(503).send({ error: { code: 'ADMIN_DATA_UNAVAILABLE' }, requestId });
}

export function adminReadDiagnostic(error: unknown): { sqlState?: string } {
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
  return typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) ? { sqlState: code } : {};
}
function logAdminReadFailure(request: FastifyRequest, error: unknown) {
  request.log.error(
    {
      event: 'admin.read.failed',
      requestId: request.id,
      route: request.routeOptions.url,
      ...adminReadDiagnostic(error),
    },
    'admin read failed',
  );
}

export function registerAdminReadRoutes(app: FastifyInstance, options: AdminReadRouteOptions) {
  app.get('/overview/revenue-timeline', async (request, reply) => {
    const parsed = z
      .object({
        range: z.enum(['today', 'last7days', 'last30days']).default('today'),
        channel: z.enum(['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN']).optional(),
      })
      .strict()
      .safeParse(request.query);
    if (!parsed.success)
      return reply.code(400).send({ error: { code: 'INVALID_QUERY' }, requestId: request.id });
    if (!options.repository) return unavailable(reply, request.id);
    try {
      return {
        data: await options.repository.revenueTimeline(parsed.data.range, parsed.data.channel),
        requestId: request.id,
      };
    } catch (error) {
      logAdminReadFailure(request, error);
      return reply.code(503).send({ error: { code: 'ADMIN_READ_FAILED' }, requestId: request.id });
    }
  });
  app.get('/orders', async (request, reply) => {
    if (!options.repository) return unavailable(reply, request.id);
    const parsed = orderQuery.safeParse(request.query);
    if (!parsed.success)
      return reply.code(400).send({ error: { code: 'INVALID_QUERY' }, requestId: request.id });
    const input: AdminOrderQuery = parsed.data;
    const role = request.adminIdentity?.role === 'owner' ? 'owner' : 'admin';
    try {
      return { data: await options.repository.listOrders(input, role), requestId: request.id };
    } catch (error) {
      logAdminReadFailure(request, error);
      return reply.code(503).send({ error: { code: 'ADMIN_READ_FAILED' }, requestId: request.id });
    }
  });
  app.get('/orders/:id', async (request, reply) => {
    const parsed = idQuery.safeParse(request.params);
    if (!parsed.success)
      return reply.code(400).send({ error: { code: 'INVALID_ORDER_ID' }, requestId: request.id });
    if (!options.repository) return unavailable(reply, request.id);
    const role = request.adminIdentity?.role === 'owner' ? 'owner' : 'admin';
    try {
      const data = await options.repository.getOrder(parsed.data.id, role);
      if (!data)
        return reply.code(404).send({ error: { code: 'ORDER_NOT_FOUND' }, requestId: request.id });
      return { data, requestId: request.id };
    } catch (error) {
      logAdminReadFailure(request, error);
      return reply.code(503).send({ error: { code: 'ADMIN_READ_FAILED' }, requestId: request.id });
    }
  });
  app.get('/customers', async (request, reply) => {
    if (!options.repository) return unavailable(reply, request.id);
    const parsed = customerQuery.safeParse(request.query);
    if (!parsed.success)
      return reply.code(400).send({ error: { code: 'INVALID_QUERY' }, requestId: request.id });
    const input: AdminCustomerQuery = parsed.data;
    try {
      const identity = request.adminIdentity!;
      const data = await options.repository.listCustomers(input, identity.role);
      if (identity.role === 'owner')
        await options.repository.auditCustomerIdentityAccess(
          identity.subject,
          'LIST',
          data.items.length,
        );
      return {
        data,
        requestId: request.id,
      };
    } catch (error) {
      logAdminReadFailure(request, error);
      return reply.code(503).send({ error: { code: 'ADMIN_READ_FAILED' }, requestId: request.id });
    }
  });
  app.get('/customers/:id', async (request, reply) => {
    const parsed = idQuery.safeParse(request.params);
    if (!parsed.success)
      return reply
        .code(400)
        .send({ error: { code: 'INVALID_CUSTOMER_ID' }, requestId: request.id });
    if (!options.repository) return unavailable(reply, request.id);
    try {
      const data = await options.repository.getCustomer(
        parsed.data.id,
        request.adminIdentity!.role,
      );
      if (!data)
        return reply
          .code(404)
          .send({ error: { code: 'CUSTOMER_NOT_FOUND' }, requestId: request.id });
      if (request.adminIdentity!.role === 'owner')
        await options.repository.auditCustomerIdentityAccess(
          request.adminIdentity!.subject,
          'DETAIL',
          1,
        );
      return { data, requestId: request.id };
    } catch (error) {
      logAdminReadFailure(request, error);
      return reply.code(503).send({ error: { code: 'ADMIN_READ_FAILED' }, requestId: request.id });
    }
  });
  app.get('/overview', async (request, reply) => {
    if (!options.repository) return unavailable(reply, request.id);
    const parsed = overviewQuery.safeParse(request.query);
    if (!parsed.success)
      return reply.code(400).send({ error: { code: 'INVALID_QUERY' }, requestId: request.id });
    try {
      return { data: await options.repository.overview(range(parsed.data)), requestId: request.id };
    } catch (error) {
      if (!(error instanceof Error && error.message === 'INVALID_DATE_RANGE'))
        logAdminReadFailure(request, error);
      return reply
        .code(error instanceof Error && error.message === 'INVALID_DATE_RANGE' ? 400 : 503)
        .send({
          error: {
            code:
              error instanceof Error && error.message === 'INVALID_DATE_RANGE'
                ? 'INVALID_DATE_RANGE'
                : 'ADMIN_READ_FAILED',
          },
          requestId: request.id,
        });
    }
  });
  app.get('/settings', async (request) => ({
    data: (await options.settings?.()) ?? { available: false, values: null, updatedAt: null },
    requestId: request.id,
  }));
  app.patch('/settings', async (request, reply) => {
    if (request.adminIdentity?.role !== 'owner')
      return reply
        .code(403)
        .send({ error: { code: 'ADMIN_OWNER_REQUIRED' }, requestId: request.id });
    const syncIntervalSchema = z
      .number()
      .int()
      .refine((value) => (SUPPLIER_SYNC_INTERVAL_SECONDS as readonly number[]).includes(value));
    const parsed = z
      .object({
        salesMaintenance: z.boolean(),
        websiteMaintenance: z
          .object({
            enabled: z.boolean(),
            title: z.string().max(120).optional(),
            message: z.string().max(600).optional(),
            expectedEndAt: z
              .string()
              .refine((v) => v.trim() === '' || Number.isFinite(Date.parse(v)), {
                message: 'INVALID_EXPECTED_END_AT',
              })
              .nullable()
              .optional(),
          })
          .strict()
          .optional(),
        catalogSyncIntervalSeconds: syncIntervalSchema,
        supplierSyncIntervals: z
          .object({
            sumistore: syncIntervalSchema.optional(),
            canboso: syncIntervalSchema.optional(),
            vuavia: syncIntervalSchema.optional(),
            nghienai: syncIntervalSchema.optional(),
            lehai: syncIntervalSchema.optional(),
          })
          .strict()
          .optional(),
        paymentEnabled: z.boolean().optional(),
        purchaseEnabled: z.boolean().optional(),
        botPollingEnabled: z.boolean().optional(),
      })
      .partial({ catalogSyncIntervalSeconds: true })
      .strict()
      .safeParse(request.body);
    if (!parsed.success || !options.updateSettings)
      return reply.code(parsed.success ? 503 : 400).send({
        error: { code: parsed.success ? 'SETTINGS_WRITE_UNAVAILABLE' : 'INVALID_SETTINGS_PATCH' },
        requestId: request.id,
      });
    try {
      const supplierSyncIntervals: AdminSettingsPatch['supplierSyncIntervals'] = parsed.data
        .supplierSyncIntervals
        ? {
            ...(parsed.data.supplierSyncIntervals.sumistore === undefined
              ? {}
              : { sumistore: parsed.data.supplierSyncIntervals.sumistore }),
            ...(parsed.data.supplierSyncIntervals.canboso === undefined
              ? {}
              : { canboso: parsed.data.supplierSyncIntervals.canboso }),
            ...(parsed.data.supplierSyncIntervals.vuavia === undefined
              ? {}
              : { vuavia: parsed.data.supplierSyncIntervals.vuavia }),
            ...(parsed.data.supplierSyncIntervals.nghienai === undefined
              ? {}
              : { nghienai: parsed.data.supplierSyncIntervals.nghienai }),
            ...(parsed.data.supplierSyncIntervals.lehai === undefined
              ? {}
              : { lehai: parsed.data.supplierSyncIntervals.lehai }),
          }
        : undefined;
      const patch: AdminSettingsPatch = {
        salesMaintenance: parsed.data.salesMaintenance,
        ...(parsed.data.websiteMaintenance === undefined
          ? {}
          : {
              websiteMaintenance: {
                enabled: parsed.data.websiteMaintenance.enabled,
                ...(parsed.data.websiteMaintenance.title === undefined
                  ? {}
                  : { title: parsed.data.websiteMaintenance.title }),
                ...(parsed.data.websiteMaintenance.message === undefined
                  ? {}
                  : { message: parsed.data.websiteMaintenance.message }),
                ...(parsed.data.websiteMaintenance.expectedEndAt === undefined
                  ? {}
                  : { expectedEndAt: parsed.data.websiteMaintenance.expectedEndAt }),
              },
            }),
        ...(parsed.data.catalogSyncIntervalSeconds === undefined
          ? {}
          : { catalogSyncIntervalSeconds: parsed.data.catalogSyncIntervalSeconds }),
        ...(supplierSyncIntervals ? { supplierSyncIntervals } : {}),
        ...(parsed.data.paymentEnabled === undefined
          ? {}
          : { paymentEnabled: parsed.data.paymentEnabled }),
        ...(parsed.data.purchaseEnabled === undefined
          ? {}
          : { purchaseEnabled: parsed.data.purchaseEnabled }),
        ...(parsed.data.botPollingEnabled === undefined
          ? {}
          : { botPollingEnabled: parsed.data.botPollingEnabled }),
      };
      return {
        data: await options.updateSettings(patch, request.adminIdentity.subject),
        requestId: request.id,
      };
    } catch {
      return reply
        .code(503)
        .send({ error: { code: 'SETTINGS_WRITE_FAILED' }, requestId: request.id });
    }
  });
}
