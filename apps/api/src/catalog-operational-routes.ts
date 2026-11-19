import type { FastifyInstance } from 'fastify';
import { CatalogError } from '@sumistore/catalog';
import { catalogId as id, trigger, type CatalogApi } from './catalog-route-context.js';

export function registerCatalogOperationalRoutes(app: FastifyInstance, api: CatalogApi) {
  app.get('/supplier/wallet', async (request) => ({
    data: { ...(await api.repository.wallet()), configured: !!api.sync },
    requestId: request.id,
  }));
  app.post('/supplier/wallet/refresh', async (request, reply) => {
    if (!api.sync) throw new CatalogError('SUPPLIER_CONFIG_OR_CONSENT_MISSING', 503);
    await api.sync.refreshBalance(request.adminIdentity!.subject);
    reply.header('cache-control', 'no-store');
    return {
      data: { ...(await api.repository.wallet()), configured: !!api.sync },
      requestId: request.id,
    };
  });
  app.get('/catalog/sync-runs', async (request) => ({
    data: await api.repository.runs(),
    requestId: request.id,
  }));
  app.get('/catalog/sync-runs/:id', async (request) => {
    const run = (await api.repository.runs(id(request.params)))[0];
    if (!run) throw new CatalogError('SYNC_RUN_NOT_FOUND', 404);
    return { data: run, requestId: request.id };
  });
  app.post('/catalog/sync-runs', async (request, reply) => {
    const parsed = trigger.safeParse(request.body);
    if (!parsed.success) throw new CatalogError('INVALID_SYNC_REQUEST', 400);
    if (!api.sync) throw new CatalogError('SUPPLIER_CONFIG_OR_CONSENT_MISSING', 503);
    const runId = await api.sync.start(parsed.data, request.adminIdentity!.subject);
    return reply.code(202).send({ data: { id: runId, status: 'RUNNING' }, requestId: request.id });
  });
  app.get('/catalog/health', async (request) => ({
    data: await api.repository.health(),
    requestId: request.id,
  }));
}
