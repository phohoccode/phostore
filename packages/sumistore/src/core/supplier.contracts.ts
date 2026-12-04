/** Server-only canonical contracts. No vendor envelopes, credentials or public DTOs. */
export type ProductQuery = {
  page?: number;
  limit?: number;
  search?: string;
  categoryId?: string;
  inStockOnly?: boolean;
};
export type CatalogProduct = {
  externalId: string;
  title: string;
  description: string | null;
  categoryId: string | null;
  categoryName: string | null;
  costVnd: number | null;
  stockCount: number | null;
  stockStatus: 'IN_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN';
  active: boolean;
};
export type CatalogCategory = { externalId: string; name: string };
export type CatalogPage = {
  products: CatalogProduct[];
  page: number;
  limit: number;
  total: number;
};
export interface CatalogSource {
  products(query: ProductQuery, signal?: AbortSignal): Promise<CatalogPage>;
  product(id: string, signal?: AbortSignal): Promise<CatalogProduct>;
  categories(signal?: AbortSignal): Promise<CatalogCategory[]>;
  balance(signal?: AbortSignal): Promise<number>;
}
/** Decimal amounts are canonical strings in the supplied currency, never converted implicitly. */
export type SupplierMoney = Readonly<{ amount: string; currency: string }>;
export type SupplierOfferSnapshot = Readonly<{
  supplierId: string;
  externalId: string;
  title: string;
  description: string | null;
  productType: string;
  price: SupplierMoney;
  stockCount: number | null;
  stockStatus: 'IN_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN';
  metadata: Readonly<Record<string, unknown>>;
}>;
export type SupplierWallet = Readonly<{
  supplierId: string;
  money: SupplierMoney;
  balanceVnd?: string | null;
  balanceUsd?: string | null;
  usdtBalance?: string | null;
  usdRate?: string | null;
  updatedAt: string | null;
}>;
export type SupplierOrderMetadata = Readonly<{
  supplierId: string;
  supplierOrderId: string | null;
  productName: string | null;
  status: 'completed' | 'paid' | 'processing' | 'failed' | 'unknown';
  quantity: number | null;
  amountVnd: string | null;
  amountUsd: string | null;
  createdAt: string | null;
  paidAt: string | null;
  deliveredAt: string | null;
}>;
export type SupplierPurchaseRequest = { productId: string; quantity: number; partnerRef: string };
/** Supplier-specific fields are optional so legacy SumiStore callers keep the same payload. */
export type PurchaseInput = SupplierPurchaseRequest & {
  unitCostVnd: number;
  productType?: string;
  customerEmail?: string;
  customerAccounts?: readonly string[];
  slotMonths?: number;
  purchaseRequirements?: Readonly<{
    customerEmail?: boolean;
    customerAccounts?: boolean;
    customerAccountEmailFormat?: boolean;
    slotMonths?: boolean;
    quantityFixed?: number;
    allowedMonths?: readonly number[];
  }>;
  /** Durable CanBoSo identity; never logged or generated again after dispatch. */
  idempotencyKey?: string;
};
export type PurchaseResult =
  | { kind: 'CONFIRMED'; httpStatus: 200 | 201; supplierOrderCode: string; items: string[] }
  | {
      kind: 'DEFINITIVE_FAILURE' | 'AMBIGUOUS';
      httpStatus: number | null;
      reason: string;
      supplierOrderCode?: string;
      evidence?: unknown;
    }
  | {
      kind: 'PENDING';
      supplierPayment: 'paid' | 'processing';
      httpStatus: number | null;
      supplierOrderCode?: string;
      reason: string;
      evidence?: unknown;
    };
export type HistoricalPurchaseResult = PurchaseResult | { kind: 'NOT_FOUND' | 'NOT_SUPPORTED' };
export interface PartnerPurchaseProvider {
  readonly mode: 'TEST' | 'LIVE';
  purchase(input: PurchaseInput): Promise<PurchaseResult>;
  findHistoricalPurchase(value: string | PurchaseInput): Promise<HistoricalPurchaseResult>;
  /** Only decode provider evidence using the adapter that created the purchase. */
  normalizeEvidence?(input: PurchaseInput, status: number, body: unknown): PurchaseResult;
  /** Exact immutable supplier reference only; never fuzzy-match order history. */
  lookupOrder?(input: PurchaseInput, supplierOrderCode: string): Promise<PurchaseResult>;
}
