import type { FastifyInstance } from 'fastify';
import type { CatalogApi } from './catalog-route-context.js';
import { installCatalogErrorHandler } from './catalog-route-context.js';
import { registerCatalogSupplierRoutes } from './catalog-supplier-routes.js';
import { registerCatalogProductRoutes } from './catalog-product-routes.js';
import { registerCatalogImageRoutes } from './catalog-image-routes.js';
import { registerCatalogOperationalRoutes } from './catalog-operational-routes.js';
export type { CatalogApi } from './catalog-route-context.js';
export { registerPublicCatalogRoutes } from './catalog-public-routes.js';

/** Catalog hooks and errors are isolated from sibling Admin domains. */
export function registerCatalogRoutes(app: FastifyInstance, api: CatalogApi) {
  app.register(async (catalog) => {
    installCatalogErrorHandler(catalog);
    registerCatalogSupplierRoutes(catalog, api);
    registerCatalogProductRoutes(catalog, api);
    registerCatalogImageRoutes(catalog, api);
    registerCatalogOperationalRoutes(catalog, api);
  });
}
