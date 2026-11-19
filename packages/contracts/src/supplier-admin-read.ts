import { isSupplierId } from './supplier-policy.js';

export type SupplierAdminReadEndpoint =
  'status' | 'balance' | 'products' | 'orders' | 'reconciliation';
export type SupplierAdminReadQuery = Readonly<Record<string, string | number | undefined>>;

export function hasOnlyQueryKeys(query: URLSearchParams, allowed: readonly string[]): boolean {
  return [...query.keys()].every((key) => allowed.includes(key) && query.getAll(key).length === 1);
}

type ReadProfile = {
  firstPage: number;
  maxPage: number;
  sizeKey: 'limit' | 'size';
  productFilters: readonly string[];
};
const standard: ReadProfile = { firstPage: 1, maxPage: 100, sizeKey: 'limit', productFilters: [] };
// Legacy wire compatibility. New suppliers using the standard read contract need no BFF branch.
const profiles: ReadonlyMap<string, ReadProfile> = new Map([
  [
    'vuavia',
    { firstPage: 0, maxPage: 9999, sizeKey: 'size', productFilters: ['q', 'categoryId', 'sort'] },
  ],
]);

type SupplierReadPathResult = { path: string } | { error: string; status: 400 | 404 };
const integer = (value: string, min: number, max: number) =>
  /^\d+$/.test(value) &&
  Number.isSafeInteger(Number(value)) &&
  Number(value) >= min &&
  Number(value) <= max;

/** Finite GET-only metadata paths; never accepts arbitrary URLs, mutations or delivery endpoints. */
export function supplierAdminReadPath(
  supplierId: string,
  endpoint: string,
  query: URLSearchParams,
  orderId?: string,
): SupplierReadPathResult {
  if (!isSupplierId(supplierId)) return { error: 'INVALID_SUPPLIER_ID', status: 400 };
  if (!['status', 'balance', 'products', 'orders', 'reconciliation'].includes(endpoint))
    return { error: 'ADMIN_ROUTE_NOT_FOUND', status: 404 };
  if (
    orderId !== undefined &&
    (endpoint !== 'orders' || !integer(orderId, 1, Number.MAX_SAFE_INTEGER))
  )
    return { error: 'INVALID_ORDER_ID', status: 400 };
  const profile = profiles.get(supplierId) ?? standard;
  const paginated =
    orderId === undefined && ['products', 'orders', 'reconciliation'].includes(endpoint);
  const allowed = paginated
    ? ['page', profile.sizeKey, ...(endpoint === 'products' ? profile.productFilters : [])]
    : [];
  if (!hasOnlyQueryKeys(query, allowed)) return { error: 'INVALID_QUERY', status: 400 };
  for (const [key, value] of query) {
    if (
      (key === 'page' && !integer(value, profile.firstPage, profile.maxPage)) ||
      (key === profile.sizeKey && !integer(value, 1, 100)) ||
      (key === 'categoryId' && !integer(value, 1, Number.MAX_SAFE_INTEGER)) ||
      (key === 'q' && value.length > 200) ||
      (key === 'sort' && !['newest', 'price_asc', 'price_desc'].includes(value))
    )
      return { error: 'INVALID_QUERY', status: 400 };
  }
  const suffix = orderId === undefined ? '' : `/${Number(orderId)}`;
  const search = query.toString();
  return {
    path: `suppliers/${encodeURIComponent(supplierId)}/${endpoint}${suffix}${search ? `?${search}` : ''}`,
  };
}
