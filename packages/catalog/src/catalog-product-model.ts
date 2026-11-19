import type { QueryResultRow } from 'pg';
import { catalogPublishReasonCodes, type CatalogProductDto } from '@sumistore/contracts';
import { CatalogError } from './sync-types.js';
import { productImagePublicUrl } from './website-image-storage.js';

export type CatalogRow = QueryResultRow;
type Row = CatalogRow;
export type CatalogPolicy = {
  minMarginBps: number;
  maxAgeSeconds: number;
  lowBalanceVnd: number;
  costIncreaseHaltBps?: number;
};

export function safeMoney(value: unknown): number | null {
  if (value == null) return null;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0)
    throw new CatalogError('MONEY_OUT_OF_RANGE', 500);
  return number;
}
export const iso = (value: Date | string): string => new Date(value).toISOString();

export class CatalogPublishValidationError extends CatalogError {
  constructor(
    readonly reasonCodes: ReturnType<typeof catalogPublishReasonCodes>,
    readonly diagnostics: {
      persistedPublished: boolean;
      requestedPublish: true;
      version: number;
      effectiveSellable: false;
      evaluatedAt: string;
      lastSyncedAt: string;
      maxAgeSeconds: number;
      supplierActive: boolean;
      stockStatus: CatalogProductDto['stockStatus'];
      availableStock: number | null;
      salePriceVnd: number | null;
      supplierCostVnd: number | null;
      marginBps: number | null;
      minimumMarginBps: number;
      reviewedCostVnd: number | null;
    },
  ) {
    super('PUBLISH_VALIDATION_FAILED', 422);
  }
}
/** Pure derived status and warnings. The same policy is used for reads and publish validation. */
export function catalogProductDto(
  r: Row,
  policy: CatalogPolicy,
  evaluatedAt = Date.now(),
): CatalogProductDto {
  const price = safeMoney(r.sale_price_vnd),
    cost = safeMoney(r.cost_price_vnd);
  const margin = price !== null && cost !== null ? price - cost : null;
  const bps = margin !== null && price ? Number((BigInt(margin) * 10000n) / BigInt(price)) : null;
  const floor = Math.max(policy.minMarginBps, Number(r.margin_floor_bps));
  const age = evaluatedAt - new Date(r.synced_at).getTime();
  const maxAgeSeconds =
    r.supplier_id === 'canboso' ? Math.min(60, policy.maxAgeSeconds) : policy.maxAgeSeconds;
  const fresh = r.synced_at != null && age >= -5000 && age <= maxAgeSeconds * 1000;
  const warnings: string[] = [];
  if (
    r.availability_checked_at &&
    new Date(r.availability_checked_at).getTime() >= new Date(r.synced_at).getTime() &&
    r.availability_status !== 'AVAILABLE'
  )
    warnings.push(`PREFLIGHT_${r.availability_status}`);
  if (price === null) warnings.push('PRICE_REQUIRED');
  if (cost === null) warnings.push('COST_UNKNOWN');
  if (bps !== null && bps < floor) warnings.push('MARGIN_BELOW_MINIMUM');
  const reviewed = safeMoney(r.reviewed_cost_price_vnd);
  if (
    cost !== null &&
    reviewed !== null &&
    cost > reviewed &&
    (reviewed === 0 ||
      BigInt(cost - reviewed) * 10000n >
        BigInt(reviewed) * BigInt(policy.costIncreaseHaltBps ?? 1000))
  )
    warnings.push('COST_INCREASE_REVIEW_REQUIRED');
  if (!fresh) warnings.push('SUPPLIER_DATA_STALE');
  if (!r.supplier_active) warnings.push('SUPPLIER_UNAVAILABLE');
  if (r.stock_status === 'UNKNOWN') warnings.push('STOCK_UNKNOWN');
  if (r.stock_status === 'OUT_OF_STOCK') warnings.push('OUT_OF_STOCK');
  if (!r.title_approved || !r.overrides_updated_at) warnings.push('TITLE_APPROVAL_REQUIRED');
  const effective = Boolean(r.sellable) && warnings.length === 0;
  const status =
    !r.sellable || !r.supplier_active
      ? 'DISABLED'
      : r.stock_status === 'OUT_OF_STOCK'
        ? 'OUT_OF_STOCK'
        : !effective
          ? 'UNKNOWN'
          : 'ACTIVE';
  return {
    supplierAvailability: {
      status: r.availability_status ?? 'UNKNOWN',
      reason: r.availability_reason ?? null,
      source: r.availability_source ?? null,
      checkedAt: r.availability_checked_at ? iso(r.availability_checked_at) : null,
      freshness: !r.availability_checked_at
        ? 'UNKNOWN'
        : evaluatedAt - new Date(r.availability_checked_at).getTime() <= 45000
          ? 'FRESH'
          : 'STALE',
      stockQty: r.availability_stock_qty ?? null,
    },
    id: r.id,
    websiteImageUrl: productImagePublicUrl(r.website_image_path, String(r.id)),
    title: r.display_name,
    description: r.display_description,
    usageInstructions: r.usage_instructions,
    warrantyPolicy: r.warranty_policy,
    categoryId: r.category_id,
    categoryName: r.category_name ?? 'Chưa phân loại',
    salePriceVnd: price,
    supplierCostVnd: cost,
    availableStock: r.stock_qty,
    stockStatus: r.stock_status,
    status,
    isPublished: r.sellable,
    effectiveSellable: effective,
    lastSyncedAt: iso(r.synced_at),
    updatedAt: iso(r.updated_at),
    version: r.version,
    sortOrder: r.sort_order,
    marginVnd: margin,
    marginBps: bps,
    minimumMarginBps: floor,
    warnings,
    supplier: {
      externalId: r.supplier_product_id,
      title: r.supplier_name,
      description: r.supplier_description,
      active: r.supplier_active,
    },
    supplierId: String(r.supplier_id || 'sumistore'),
    productType: r.product_type == null ? null : String(r.product_type),
    deliveryType: r.delivery_type == null ? null : String(r.delivery_type),
    purchaseRequirements: r.purchase_requirements ?? null,
  };
}
