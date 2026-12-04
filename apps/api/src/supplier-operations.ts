import { CatalogError, SupplierOperationsRegistry } from '@sumistore/catalog';
import type { CatalogApi } from './catalog-route-context.js';

/** Composition boundary: vendor wiring lives here, never in HTTP dispatch. */
export function createSupplierOperations(api: CatalogApi): SupplierOperationsRegistry {
  const registry = new SupplierOperationsRegistry();
  const sales = (id: string) =>
    api.supplierSales?.supports(id)
      ? {
          status: () => api.supplierSales!.status(id),
          enable: (actor: string, approval?: import('@sumistore/contracts').SupplierApproval) =>
            api.supplierSales!.enable(id, actor, approval),
          disable: (actor: string) => api.supplierSales!.disable(id, actor),
          requiresOwnerApproval: api.supplierSales.requiresOwnerApproval(id),
        }
      : undefined;
  registry.register('sumistore', {
    health: async () => {
      const health = await api.repository.health();
      return {
        supplierId: 'sumistore',
        configured: !!api.sync,
        freshness:
          api.sync && health.supplierHealth === 'ONLINE'
            ? 'FRESH'
            : health.lastSuccessfulSyncAt
              ? 'STALE'
              : 'UNKNOWN',
        fetchedAt: health.lastSuccessfulSyncAt,
        lastAttemptAt: health.latestRun?.startedAt ?? null,
        refreshAvailableAt: null,
        errorCode: !api.sync
          ? 'SUPPLIER_CONFIG_OR_CONSENT_MISSING'
          : (health.latestRun?.errorCode ?? null),
      };
    },
    sync: async (actor) => {
      if (!api.sync) throw new CatalogError('SUPPLIER_CONFIG_OR_CONSENT_MISSING', 503);
      return {
        supplierId: 'sumistore',
        mode: 'RUN',
        id: await api.sync.start({ kind: 'FULL' }, actor),
        status: 'RUNNING',
      };
    },
    ...(sales('sumistore') ? { sales: sales('sumistore')! } : {}),
  });
  registry.register('canboso', {
    health: async () =>
      api.canbosoRead
        ? api.canbosoRead.catalogHealth()
        : {
            supplierId: 'canboso',
            configured: false,
            freshness: 'UNKNOWN',
            fetchedAt: null,
            lastAttemptAt: null,
            refreshAvailableAt: null,
            errorCode: 'CANBOSO_NOT_CONFIGURED',
          },
    sync: async () => {
      if (!api.canbosoRead) throw new CatalogError('CANBOSO_NOT_CONFIGURED', 503);
      return {
        supplierId: 'canboso',
        mode: 'SNAPSHOT',
        snapshot: await api.canbosoRead.refresh('products'),
      };
    },
    ...(sales('canboso') || api.canbosoSales
      ? { sales: sales('canboso') ?? api.canbosoSales! }
      : {}),
  });
  registry.register('vuavia', {
    health: async () => {
      if (!api.vuaviaRead) throw new CatalogError('VUAVIA_NOT_CONFIGURED', 503);
      return api.vuaviaRead.catalogHealth();
    },
    sync: async (actor) => {
      if (!api.vuaviaRead) throw new CatalogError('VUAVIA_NOT_CONFIGURED', 503);
      return {
        supplierId: 'vuavia',
        mode: 'SNAPSHOT',
        snapshot: await api.vuaviaRead.refresh('products', actor),
      };
    },
    ...(sales('vuavia') ? { sales: sales('vuavia')! } : {}),
  });
  registry.register('nghienai', {
    health: async () =>
      api.nghienaiRead
        ? api.nghienaiRead.catalogHealth()
        : {
            supplierId: 'nghienai',
            configured: false,
            freshness: 'UNKNOWN',
            fetchedAt: null,
            lastAttemptAt: null,
            refreshAvailableAt: null,
            errorCode: 'NGHIENAI_NOT_CONFIGURED',
          },
    sync: async (actor) => {
      if (!api.nghienaiRead) throw new CatalogError('NGHIENAI_NOT_CONFIGURED', 503);
      return {
        supplierId: 'nghienai',
        mode: 'SNAPSHOT',
        snapshot: await api.nghienaiRead.refresh('products', actor),
      };
    },
    ...(sales('nghienai') ? { sales: sales('nghienai')! } : {}),
  });
  registry.register('lehai', {
    health: async () =>
      api.lehaiRead
        ? api.lehaiRead.catalogHealth()
        : {
            supplierId: 'lehai',
            configured: false,
            freshness: 'UNKNOWN',
            fetchedAt: null,
            lastAttemptAt: null,
            refreshAvailableAt: null,
            errorCode: 'LEHAI_NOT_CONFIGURED',
          },
    sync: async (actor) => {
      if (!api.lehaiRead) throw new CatalogError('LEHAI_NOT_CONFIGURED', 503);
      return {
        supplierId: 'lehai',
        mode: 'SNAPSHOT',
        snapshot: await api.lehaiRead.refresh('products', actor),
      };
    },
    ...(sales('lehai') ? { sales: sales('lehai')! } : {}),
  });
  return registry;
}
