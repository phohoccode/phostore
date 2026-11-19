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
