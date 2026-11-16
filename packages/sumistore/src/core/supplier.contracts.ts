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
  costVnd: number;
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
export type SupplierPurchaseRequest = { productId: string; quantity: number; partnerRef: string };
export type PurchaseInput = SupplierPurchaseRequest & { unitCostVnd: number };
export type PurchaseResult =
  | { kind: 'CONFIRMED'; httpStatus: 200 | 201; supplierOrderCode: string; items: string[] }
  | {
      kind: 'DEFINITIVE_FAILURE' | 'AMBIGUOUS';
      httpStatus: number | null;
      reason: string;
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
}
