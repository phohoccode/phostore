import type {
  CatalogSupplierHealth,
  CatalogSupplierId,
  CatalogSyncRunDto,
} from '@sumistore/contracts';
import type { AdminDataProvider } from './admin-data-provider';
import { pollCatalogSyncRun } from './catalog-sync-poll';
import { AdminApiError } from './admin-errors';
import { isSupplierId } from '@sumistore/contracts';
import type { AdminProduct } from '@/types/dashboard-view';

// Preserve existing diagnostic codes while future adapters use neutral codes.
function supplierSyncErrorCode(id: CatalogSupplierId, kind: 'config' | 'cooldown' | 'snapshot') {
  const prefix = id === 'canboso' ? 'CANBOSO' : id === 'vuavia' ? 'VUAVIA' : null;
  if (prefix)
    return `${prefix}_${kind === 'config' ? 'NOT_CONFIGURED' : kind === 'cooldown' ? 'REFRESH_COOLDOWN' : 'SNAPSHOT_NOT_AVAILABLE'}`;
  return {
    config: 'SUPPLIER_CONFIG_OR_CONSENT_MISSING',
    cooldown: 'SYNC_COOLDOWN',
    snapshot: 'SUPPLIER_SNAPSHOT_NOT_AVAILABLE',
  }[kind];
}

export type CatalogSupplierSyncProvider = Pick<
  AdminDataProvider,
  'syncCatalogSupplier' | 'getCatalogSyncRun'
>;
export type SupplierSyncOutcome =
  | { supplierId: CatalogSupplierId; ok: true }
  | { supplierId: CatalogSupplierId; ok: false; error: unknown };

export async function syncCatalogSuppliers(options: {
  provider: CatalogSupplierSyncProvider;
  suppliers: CatalogSupplierId[];
  health: Partial<Record<CatalogSupplierId, CatalogSupplierHealth | null>>;
  signal: AbortSignal;
  onProgress: (supplier: CatalogSupplierId, run: CatalogSyncRunDto) => void;
}): Promise<SupplierSyncOutcome[]> {
  return Promise.all(
    options.suppliers.map(async (supplierId) => {
      try {
        options.signal.throwIfAborted();
        const health = options.health[supplierId];
        if (health?.configured === false)
          throw new AdminApiError('', 503, supplierSyncErrorCode(supplierId, 'config'));
        if (health?.refreshAvailableAt && Date.parse(health.refreshAvailableAt) > Date.now()) {
          throw new AdminApiError('', 429, supplierSyncErrorCode(supplierId, 'cooldown'));
        }
        const result = await options.provider.syncCatalogSupplier(supplierId, {
          signal: options.signal,
        });
        options.signal.throwIfAborted();
        if (
          result.supplierId !== supplierId ||
          (result.mode === 'SNAPSHOT' && result.snapshot.supplier_id !== supplierId)
        )
          throw new AdminApiError('', 502, 'SUPPLIER_SYNC_INVALID_RESPONSE');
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
            result.snapshot.error_code ?? supplierSyncErrorCode(supplierId, 'snapshot'),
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

/** Product sync is a legacy SumiStore operation; every other source uses registry sync. */
export async function syncCatalogProductStock(options: {
  product: Pick<AdminProduct, 'supplierId' | 'supplier'>;
  provider: CatalogSupplierSyncProvider & Pick<AdminDataProvider, 'triggerCatalogSync'>;
  health: Partial<Record<CatalogSupplierId, CatalogSupplierHealth | null>>;
  signal: AbortSignal;
}) {
  options.signal.throwIfAborted();
  const supplierId = options.product.supplierId;
  if (!isSupplierId(supplierId)) throw new AdminApiError('', 422, 'PRODUCT_SUPPLIER_MISSING');
  if (supplierId !== 'sumistore') {
    const [result] = await syncCatalogSuppliers({
      ...options,
      suppliers: [supplierId],
      onProgress: () => {},
    });
    if (!result || !result.ok) throw result?.error ?? new AdminApiError('', 422, 'SYNC_FAILED');
    return;
  }
  const externalId = options.product.supplier?.externalId;
  if (!externalId) throw new AdminApiError('', 422, 'PRODUCT_SUPPLIER_ID_MISSING');
  const started = await options.provider.triggerCatalogSync(
    { kind: 'PRODUCT', productId: externalId },
    { signal: options.signal },
  );
  const run = await pollCatalogSyncRun({
    signal: options.signal,
    read: (signal) => options.provider.getCatalogSyncRun(started.id, { signal }),
    onProgress: () => {},
  });
  if (run.status !== 'SUCCEEDED') throw new AdminApiError('', 422, 'SYNC_FAILED');
}
