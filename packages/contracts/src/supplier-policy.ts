/**
 * Operational supplier policy shared by API, catalog and admin boundaries.
 *
 * Supplier APIs may expose other denominations, but the store's sellable
 * catalog and wallet gate currently accept VND only. Keeping this decision in
 * one contract prevents individual adapters from silently choosing a currency.
 */
export const SUPPLIER_OPERATIONAL_CURRENCY = 'VND' as const;
export type SupplierOperationalCurrency = typeof SUPPLIER_OPERATIONAL_CURRENCY;

/** The provider's POST retry contract, independent from our internal keys. */
export type SupplierIdempotencyGuarantee = 'VERIFIED' | 'UNVERIFIED' | 'UNSUPPORTED';

/** Opaque, supplier-owned approval payload. Adapters validate their own fields. */
export type SupplierApproval = Readonly<Record<string, unknown>>;

/** Supplier IDs are registry keys, not a closed list of current integrations. */
export const SUPPLIER_ID_PATTERN = /^[a-z][a-z0-9_-]{1,63}$/;
export type SupplierId = string & {};

export function isSupplierId(value: unknown): value is SupplierId {
  return typeof value === 'string' && SUPPLIER_ID_PATTERN.test(value);
}

export type SupplierSalesAction = { action: 'enable' | 'disable'; approval?: SupplierApproval };

/** Same strict mutation envelope at the browser gateway and API boundary. */
export function parseSupplierSalesAction(value: unknown): SupplierSalesAction | null {
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) => !['action', 'approval'].includes(key)) ||
    (value.action !== 'enable' && value.action !== 'disable')
  )
    return null;
  if ('approval' in value && (value.action !== 'enable' || !isRecord(value.approval))) return null;
  if (value.approval !== undefined) {
    try {
      if (JSON.stringify(value.approval).length > 2000) return null;
    } catch {
      return null;
    }
  }
  return value as SupplierSalesAction;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function isEmptySupplierRequest(value: unknown): value is Record<string, never> {
  return isRecord(value) && Object.keys(value).length === 0;
}

/** Provider-specific approval contract, shared without importing backend code into the BFF. */
export function isVuaviaSalesApproval(
  value: unknown,
): value is import('./vuavia.js').VuaviaSalesApproval {
  return (
    isRecord(value) &&
    Object.keys(value).every((key) =>
      ['currency', 'confirmedNonIdempotentPurchase', 'verificationReference'].includes(key),
    ) &&
    value.currency === 'VND' &&
    value.confirmedNonIdempotentPurchase === true &&
    typeof value.verificationReference === 'string' &&
    value.verificationReference.trim().length >= 10 &&
    value.verificationReference.trim().length <= 500
  );
}
