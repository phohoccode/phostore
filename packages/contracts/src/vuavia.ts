/** Admin-only metadata. Credentials and delivery strings are deliberately absent. */
export type VuaviaSalesApproval = {
  currency: 'VND';
  confirmedNonIdempotentPurchase: true;
  verificationReference: string;
};
export type VuaviaPage<T> = {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size?: number;
};
export type VuaviaProductMetadata = {
  id: number;
  name: string;
  price: number;
  stockCount: number;
  deliveryType: string;
  categoryId?: number | null;
  categoryName?: string | null;
};
export type VuaviaOrderMetadata = {
  id: number;
  productName: string | null;
  status: string;
  totalAmount: number;
  currency: 'UNVERIFIED';
  quantity: number;
  createdAt: string;
  deliveredCount?: number;
};
export type VuaviaReadSnapshot = {
  supplier_id: 'vuavia';
  configured: boolean;
  fetched_at: string | null;
  last_attempt_at: string | null;
  is_stale: boolean;
  error_code: string | null;
  data: unknown;
};
export type VuaviaStatus = {
  supplierId: 'vuavia';
  configured: boolean;
  status: 'ENABLED' | 'DISABLED';
  purchaseEnabled: boolean;
  currencyVerified: boolean;
  approvedAt: string | null;
  reads: Array<{
    endpoint: string;
    fetched_at: string | null;
    last_attempt_at: string | null;
    error_code: string | null;
  }>;
};
export type VuaviaReconciliation = {
  order_id: string;
  purchase_id: string;
  state: string;
  supplier_order_code: string | null;
  last_error_code: string | null;
  supplier_poll_count: number;
  supplier_next_poll_at: string | null;
  supplier_poll_enabled: boolean;
  reconciliation_status: string | null;
};
export type VuaviaProductsQuery = {
  page?: number;
  size?: number;
  q?: string;
  categoryId?: number;
  sort?: 'newest' | 'price_asc' | 'price_desc';
};
export type VuaviaBindReference = {
  externalOrderId: number;
  verificationReference: string;
  confirmedWithSupplier: true;
};
