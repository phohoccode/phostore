import {
  isSupplierId,
  type CatalogSupplierId,
  type CatalogSupplierHealth,
  type CatalogSyncRunDto,
} from '@sumistore/contracts';
import type { CatalogSyncInfo } from '@/types/dashboard-view';
import type { AdminDataProvider } from './admin-data-provider';
import type { SupplierSyncOutcome } from './catalog-supplier-sync';
import { AdminApiError } from './admin-errors';
import { friendlyError } from './admin-feedback';
import { formatDateTimeVi } from './formatters';
import { supplierDisplayName } from './supplier-display';

export type CatalogSyncScope = 'ALL' | CatalogSupplierId;
type SupplierRegistryProvider = Pick<AdminDataProvider, 'getCatalogSupplierIds'>;
export type CatalogSyncHealthProvider = SupplierRegistryProvider &
  Pick<AdminDataProvider, 'getCatalogSupplierHealth'>;

export async function catalogSyncSuppliersForScope(
  provider: SupplierRegistryProvider,
  scope: CatalogSyncScope,
  signal?: AbortSignal,
): Promise<CatalogSupplierId[]> {
  signal?.throwIfAborted();
  const suppliers = scope === 'ALL' ? await provider.getCatalogSupplierIds({ signal }) : [scope];
  signal?.throwIfAborted();
  if (!suppliers.length) throw new AdminApiError('', 422, 'SUPPLIER_REGISTRY_EMPTY');
  if (!suppliers.every(isSupplierId)) throw new AdminApiError('', 400, 'INVALID_SUPPLIER_ID');
  // Never POST twice because the registry accidentally repeated a key.
  return [...new Set(suppliers)];
}

export async function readCatalogSyncHealth(
  provider: CatalogSyncHealthProvider,
  scope: CatalogSyncScope,
  signal?: AbortSignal,
) {
  const suppliers = await catalogSyncSuppliersForScope(provider, scope, signal);
  const results = await Promise.allSettled(
    suppliers.map((id) => provider.getCatalogSupplierHealth(id, { signal })),
  );
  signal?.throwIfAborted();
  const healthMap: Partial<Record<CatalogSupplierId, CatalogSupplierHealth>> = {};
  const errors: unknown[] = [];
  results.forEach((result, index) => {
    if (result.status === 'fulfilled' && result.value.supplierId === suppliers[index])
      healthMap[suppliers[index]!] = result.value;
    else
      errors.push(
        result.status === 'rejected'
          ? result.reason
          : new AdminApiError('', 502, 'SUPPLIER_SYNC_INVALID_RESPONSE'),
      );
  });
  const health = Object.values(healthMap).filter((value): value is CatalogSupplierHealth =>
    Boolean(value),
  );
  const latest =
    health
      .map((h) => h.fetchedAt)
      .filter((value): value is string => Boolean(value && Number.isFinite(Date.parse(value))))
      .sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
  const summary: Pick<CatalogSyncInfo, 'status' | 'lastSyncedAt' | 'message'> = {
    lastSyncedAt: latest,
    status:
      errors.length || health.some((h) => h.errorCode)
        ? 'failed'
        : health.some((h) => h.freshness === 'STALE')
          ? 'stale'
          : health.length === suppliers.length && health.every((h) => h.freshness === 'FRESH')
            ? 'success'
            : 'idle',
    message: latest ? `Đồng bộ gần nhất: ${formatDateTimeVi(latest)}` : 'Chưa có bản ghi đồng bộ.',
  };
  return { healthMap, errors, summary };
}

export function catalogSyncProgressMessage(id: CatalogSupplierId, run: CatalogSyncRunDto) {
  return `${supplierDisplayName(id)}: Trang ${run.pages}, ${run.productsSeen} sản phẩm.`;
}

export function summarizeCatalogSync(results: SupplierSyncOutcome[]) {
  const succeeded = results.filter((result) => result.ok);
  const failed = results.filter((result) => !result.ok);
  const message = [
    succeeded.length
      ? `Đã đồng bộ: ${succeeded.map((result) => supplierDisplayName(result.supplierId)).join(', ')}.`
      : '',
    ...failed.map(
      (result) =>
        `${supplierDisplayName(result.supplierId)}: ${friendlyError(result.error, 'catalogSync')}`,
    ),
  ]
    .filter(Boolean)
    .join(' ');
  const status: CatalogSyncInfo['status'] = !results.length
    ? 'failed'
    : failed.length
      ? succeeded.length
        ? 'stale'
        : 'failed'
      : 'success';
  return {
    status,
    message:
      message ||
      friendlyError(new AdminApiError('', 422, 'SUPPLIER_REGISTRY_EMPTY'), 'catalogSync'),
    succeededCount: succeeded.length,
    errors: failed.map((result) => result.error),
  };
}
