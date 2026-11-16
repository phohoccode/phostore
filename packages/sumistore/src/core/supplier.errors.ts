export type SupplierErrorCode =
  | 'authentication'
  | 'insufficient_balance'
  | 'out_of_stock'
  | 'invalid_input'
  | 'rate_limited'
  | 'unavailable'
  | 'timeout_unknown'
  | 'reconciliation_required'
  | 'unsupported';

export class SupplierError extends Error {
  readonly name = 'SupplierError';
  constructor(
    readonly supplierId: string,
    readonly code: SupplierErrorCode,
    message = `supplier_${code}`,
    readonly retryAfterMs?: number,
    readonly legacyCode?: string,
  ) {
    super(message);
  }
}

/** Classification never uses the raw vendor message. Purchase failures stay ambiguous. */
export function supplierErrorCode(status: number, reason: string): SupplierErrorCode {
  if (status === 401 || status === 403 || reason === 'SUPPLIER_AUTH_ERROR') return 'authentication';
  if (/INSUFFICIENT.*BALANCE/.test(reason)) return 'insufficient_balance';
  if (/OUT_OF_STOCK|STOCK_UNAVAILABLE/.test(reason)) return 'out_of_stock';
  if (status === 429 || reason === 'SUPPLIER_RATE_LIMIT') return 'rate_limited';
  if (/TIMEOUT|PURCHASE_UNKNOWN/.test(reason)) return 'timeout_unknown';
  if (/PENDING|RECONCIL/.test(reason)) return 'reconciliation_required';
  if (/INVALID|SCHEMA|MISMATCH|PAGINATION/.test(reason)) return 'invalid_input';
  return 'unavailable';
}

export function unsupportedSupplierOperation(supplierId: string, operation: string): never {
  throw new SupplierError(supplierId, 'unsupported', `${supplierId}_${operation}_not_supported`);
}
