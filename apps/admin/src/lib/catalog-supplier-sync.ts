import type {
  CatalogSupplierHealth,
  CatalogSupplierId,
  CatalogSyncRunDto,
} from '@sumistore/contracts';
import type { AdminDataProvider } from './admin-data-provider';
import { pollCatalogSyncRun } from './catalog-sync-poll';
import { AdminApiError } from './admin-errors';

export async function syncCatalogSuppliers(options: {
  provider: Pick<AdminDataProvider, 'syncCatalogSupplier' | 'getCatalogSyncRun'>;
  suppliers: CatalogSupplierId[];
  health: Partial<Record<CatalogSupplierId, CatalogSupplierHealth | null>>;
  signal: AbortSignal;
  onProgress: (supplier: CatalogSupplierId, run: CatalogSyncRunDto) => void;
}) {
  return Promise.all(
    options.suppliers.map(async (supplierId) => {
      try {
        options.signal.throwIfAborted();
        const health = options.health[supplierId];
        if (health?.configured === false)
          throw new AdminApiError(
            '',
            503,
            supplierId === 'canboso'
              ? 'CANBOSO_NOT_CONFIGURED'
              : supplierId === 'vuavia'
                ? 'VUAVIA_NOT_CONFIGURED'
                : 'SUPPLIER_CONFIG_OR_CONSENT_MISSING',
          );
        if (health?.refreshAvailableAt && Date.parse(health.refreshAvailableAt) > Date.now()) {
          throw new AdminApiError(
            '',
            429,
            supplierId === 'canboso'
              ? 'CANBOSO_REFRESH_COOLDOWN'
              : supplierId === 'vuavia'
                ? 'VUAVIA_REFRESH_COOLDOWN'
                : 'SYNC_COOLDOWN',
          );
        }
        const result = await options.provider.syncCatalogSupplier(supplierId, {
          signal: options.signal,
        });
        options.signal.throwIfAborted();
        if (result.mode === 'RUN') {
          const run = await pollCatalogSyncRun({
            signal: options.signal,
            read: (signal) => options.provider.getCatalogSyncRun(result.id, { signal }),
            onProgress: (run) => options.onProgress(supplierId, run),
          });
          if (run.status !== 'SUCCEEDED') throw new AdminApiError('', 422, 'SYNC_FAILED');
        } else if (
          result.snapshot.error_code ||
          !result.snapshot.fetched_at ||
          result.snapshot.is_stale
        ) {
          throw new AdminApiError(
            '',
            422,
            result.snapshot.error_code ??
              (supplierId === 'vuavia'
                ? 'VUAVIA_SNAPSHOT_NOT_AVAILABLE'
                : 'CANBOSO_SNAPSHOT_NOT_AVAILABLE'),
          );
        }
        return { supplierId, ok: true as const };
      } catch (error) {
        options.signal.throwIfAborted();
        return { supplierId, ok: false as const, error };
      }
    }),
  );
}
