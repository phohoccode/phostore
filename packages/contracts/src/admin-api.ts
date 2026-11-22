import type { CatalogProductDto, CatalogSupplierId } from './catalog.js';
import type { PaymentStatus } from './payment.js';
import type { FulfillmentStatus } from './fulfillment.js';

/** Shared wire requests. Browser UI sentinels and projections belong to the browser provider. */
export type CatalogProductQuery = {
  page?: number;
  limit?: number;
  search?: string;
  categoryId?: string;
  status?: CatalogProductDto['status'] | 'IN_STOCK' | 'UNPRICED' | 'ATTENTION';
  sort?: 'default' | 'price_desc' | 'price_asc' | 'profit_desc' | 'stock_desc';
  supplierId?: CatalogSupplierId;
  ids?: string[];
};

export type CatalogProductPatch = {
  version: number;
  title?: string;
  description?: string | null;
  salePriceVnd?: number | null;
  isPublished?: boolean;
  sortOrder?: number;
  minimumMarginBps?: number;
};

export type CatalogSyncInput =
  | { kind: 'FULL' }
  | { kind: 'BALANCE' }
  | { kind: 'PRODUCT'; productId: string }
  | { kind: 'PARTIAL'; search?: string; categoryId?: string; inStockOnly?: boolean };

export type CatalogSyncStart = { id: string; status: 'RUNNING' };

export type PaymentQuery = {
  page?: number;
  limit?: number;
  status?: PaymentStatus;
  search?: string;
  channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
  from?: string;
  to?: string;
  dateField?: 'createdAt' | 'paidAt';
};

export type FulfillmentQuery = {
  page?: number;
  limit?: number;
  status?: FulfillmentStatus;
  search?: string;
  channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
};

export type ReconciliationQuery = {
  page?: number;
  limit?: number;
  search?: string;
  channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
  from?: string;
  to?: string;
  dateField?: 'createdAt' | 'paidAt';
};

export type AdminOrderListQuery = {
  publicCode?: string | undefined;
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
  from?: string;
  to?: string;
  channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
  dateField?: 'createdAt' | 'paidAt';
  sort?: 'createdAt' | 'amountVnd';
  direction?: 'asc' | 'desc';
};

export type AdminCustomerListQuery = {
  page?: number;
  limit?: number;
  search?: string;
  from?: string;
  to?: string;
  channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
};

export type AdminAnnouncementQuery = {
  page?: number;
  limit?: number;
  status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  kind?: 'INFO' | 'PROMOTION' | 'MAINTENANCE' | 'IMPORTANT';
  placement?: 'BAR' | 'CENTER' | 'MODAL';
  search?: string;
};

export type AdminOverviewQuery = { from?: string; to?: string };

export type AdminOrderResolutionQuery = {
  status?: string;
  page?: number;
  limit?: number;
  overdue?: boolean;
  channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
};
