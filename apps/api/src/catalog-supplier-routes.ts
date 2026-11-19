import type { FastifyInstance } from 'fastify';
import { CatalogError } from '@sumistore/catalog';
import { supplierId as resolveSupplierId, type CatalogApi } from './catalog-route-context.js';
import { createCatalogSupplierService } from './catalog-supplier-service.js';
import { isEmptySupplierRequest, parseSupplierSalesAction } from '@sumistore/contracts';

export function registerCatalogSupplierRoutes(app: FastifyInstance, api: CatalogApi) {
  const service = createCatalogSupplierService(api);
  // Registry enumeration: admin UI and callers list registered suppliers instead of a hardcoded array.
  app.get('/catalog/suppliers', async (request) => ({
    data: await api.repository.knownSupplierIds(),
    requestId: request.id,
  }));
  app.get('/catalog/suppliers/:supplierId/health', async (request) => {
    const supplierId = await resolveSupplierId(api, request.params);
    if (Object.keys(request.query as object).length) throw new CatalogError('INVALID_QUERY', 400);
    return { data: await service.health(supplierId), requestId: request.id };
  });
  app.post('/catalog/suppliers/:supplierId/sales', async (request) => {
    if (request.headers.origin || request.headers['sec-fetch-site'] === 'cross-site')
      throw new CatalogError('ORIGIN_FORBIDDEN', 403);
    const supplierId = await resolveSupplierId(api, request.params);
    const parsed = parseSupplierSalesAction(request.body);
    if (!parsed) throw new CatalogError('INVALID_SALES_ACTION', 400);
    if (Object.keys(request.query as object).length) throw new CatalogError('INVALID_QUERY', 400);
    return {
      data: await service.changeSales(supplierId, parsed, request.adminIdentity!),
      requestId: request.id,
    };
  });
  app.post('/catalog/suppliers/:supplierId/sync', async (request, reply) => {
    if (request.headers.origin || request.headers['sec-fetch-site'] === 'cross-site')
      throw new CatalogError('ORIGIN_FORBIDDEN', 403);
    const supplierId = await resolveSupplierId(api, request.params);
    if (!isEmptySupplierRequest(request.body) || Object.keys(request.query as object).length)
      throw new CatalogError('INVALID_SYNC_REQUEST', 400);
    const result = await service.sync(supplierId, request.adminIdentity!.subject);
    return reply
      .code(result.mode === 'RUN' ? 202 : 200)
      .send({ data: result, requestId: request.id });
  });
}
