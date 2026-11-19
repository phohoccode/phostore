'use client';

import { isCanbosoWalletResponse, supplierAdminReadPath } from '@sumistore/contracts';
import type {
  SupplierAdminReadEndpoint,
  SupplierAdminReadQuery,
  CatalogProductDto,
  CatalogProductImageDto,
  CatalogWalletDto,
  CanbosoWalletResponse,
  CatalogSyncRunDto,
  CatalogProductStatsDto,
  CatalogSourceOfferPage,
  CatalogOfferQuery,
  CatalogScopeQuery,
  CatalogSupplierId,
  CatalogSupplierHealth,
  CatalogSupplierSyncResult,
  PaymentPage,
  PaymentMetrics,
  PaymentHealth,
  AdminPaymentDetail,
  FulfillmentPage,
  FulfillmentDetail,
  FulfillmentHealth,
  FulfillmentMetrics,
  AdminOrderPage,
  AdminOrderDetail,
  AdminOrderResolutionDto,
  RefundAdminAction,
  RefundAdminActionInput,
  AdminCustomerPage,
  AdminCustomerDetail,
  AdminOverviewDto,
  AdminSettingsDto,
  AdminSettingsPatch,
  BotContentDto,
  BotContentPatch,
  BotContentReset,
  BotContentPreview,
  BotCommandsDto,
  AdminAnnouncementDto,
  AnnouncementDto,
  AnnouncementInput,
  AnnouncementPatch,
  AnnouncementPage,
  DiscountCodeInput,
  AdminDiscountCode,
  DiscountListQuery,
  DiscountPage,
  VuaviaStatus,
  VuaviaReadSnapshot,
  VuaviaPage,
  VuaviaProductMetadata,
  VuaviaOrderMetadata,
  VuaviaProductsQuery,
  VuaviaReconciliation,
  VuaviaBindReference,
} from '@sumistore/contracts';

import type { AdminOverview } from '@/types/dashboard-view';
import { isValidAdminBadgesDto, type AdminBadgesDto } from './admin-badges';
import { catalogProductsQueryCache } from './query-cache';

/* -------------------------------------------------------------------------- */
/*                                ERROR TYPES                                 */
/* -------------------------------------------------------------------------- */

export {
  AdminApiError,
  AdminAuthRequiredError,
  AdminConflictError,
  AdminSupplierConsentMissingError,
  AdminBackendUnavailableError,
} from './admin-errors';
import { AdminApiError } from './admin-errors';
import { errorFromResponse } from './admin-feedback';
import { AdminQueryClient } from './admin-query-client';

export { AdminQueryClient } from './admin-query-client';

/* -------------------------------------------------------------------------- */
/*                               SHARED SCHEMAS                               */
/* -------------------------------------------------------------------------- */

export interface RequestOptions {
  signal?: AbortSignal;
}

export type CatalogCategory = {
  id: string;
  name: string;
  active: boolean;
  productCount: number;
  lastSyncedAt: string | null;
};

export type CatalogProductPage = {
  items: CatalogProductDto[];
  page: number;
  limit: number;
  total: number;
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

/* -------------------------------------------------------------------------- */
/*                          ADMIN DATA PROVIDER IFACE                         */
/* -------------------------------------------------------------------------- */

export interface AdminDataProvider {
  getRevenueTimeline(
    range: import('@sumistore/contracts').OverviewTimelineRange,
    queryOrOptions?:
      { channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN' } | RequestOptions,
    options?: RequestOptions,
  ): Promise<import('@sumistore/contracts').OverviewTimeline>;
  // Catalog
  getCatalogCategories(
    queryOrOptions?: { supplierId?: CatalogSupplierId } | RequestOptions,
    options?: RequestOptions,
  ): Promise<CatalogCategory[]>;
  getCatalogSupplierIds(): Promise<CatalogSupplierId[]>;
  getCatalogProducts(
    query?: {
      page?: number;
      limit?: number;
      search?: string;
      categoryId?: string;
      status?: string;
      sort?: 'default' | 'price_desc' | 'price_asc' | 'profit_desc' | 'stock_desc';
      supplierId?: CatalogSupplierId;
    },
    options?: RequestOptions,
  ): Promise<CatalogProductPage>;
  getCatalogProductStats(
    queryOrOptions?: CatalogScopeQuery | RequestOptions,
    options?: RequestOptions,
  ): Promise<CatalogProductStatsDto>;
  getCatalogOffers(
    query?: CatalogOfferQuery,
    options?: RequestOptions,
  ): Promise<CatalogSourceOfferPage>;
  /** Registered supplier ids from the server-side registry; the admin UI enumerates these. */
  getSupplierIds(options?: RequestOptions): Promise<CatalogSupplierId[]>;
  getCatalogSupplierHealth(
    supplierId: CatalogSupplierId,
    options?: RequestOptions,
  ): Promise<CatalogSupplierHealth>;
  syncCatalogSupplier(
    supplierId: CatalogSupplierId,
    options?: RequestOptions,
  ): Promise<CatalogSupplierSyncResult>;
  setCanbosoSalesEnabled(
    enabled: boolean,
    options?: RequestOptions,
  ): Promise<import('@sumistore/contracts').CanbosoSalesControlDto>;
  setSupplierSalesEnabled(
    supplierId: CatalogSupplierId,
    enabled: boolean,
    options?: RequestOptions,
    approval?: import('@sumistore/contracts').SupplierApproval,
  ): Promise<import('@sumistore/contracts').SupplierSalesControlDto>;
  getCatalogProduct(id: string, options?: RequestOptions): Promise<CatalogProductDto>;
  updateCatalogProduct(
    id: string,
    patch: CatalogProductPatch,
    options?: RequestOptions,
  ): Promise<CatalogProductDto>;
  uploadCatalogProductImage(
    id: string,
    version: number,
    file: Blob,
    options?: RequestOptions,
  ): Promise<CatalogProductImageDto>;
  removeCatalogProductImage(
    id: string,
    version: number,
    options?: RequestOptions,
  ): Promise<CatalogProductImageDto>;
  getSupplierWallet(options?: RequestOptions): Promise<CatalogWalletDto>;
  refreshSupplierWallet(options?: RequestOptions): Promise<CatalogWalletDto>;
  /** Finite metadata reads for registered suppliers; response schemas remain domain-specific. */
  getSupplierRead(
    supplierId: CatalogSupplierId,
    endpoint: SupplierAdminReadEndpoint,
    query?: SupplierAdminReadQuery,
    options?: RequestOptions,
    orderId?: number,
  ): Promise<unknown>;
  getCanbosoProducts(
    query?: { page?: number; limit?: number },
    options?: RequestOptions,
  ): Promise<any>;
  getCanbosoBalance(options?: RequestOptions): Promise<CanbosoWalletResponse>;
  getCanbosoOrders(
    query?: { page?: number; limit?: number },
    options?: RequestOptions,
  ): Promise<any>;
  refreshCanboso(endpoint: 'balance', options?: RequestOptions): Promise<CanbosoWalletResponse>;
  refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
    options?: RequestOptions,
  ): Promise<import('@sumistore/contracts').CanbosoReadResponse>;
  getVuaviaStatus(options?: RequestOptions): Promise<VuaviaStatus>;
  getVuaviaBalance(options?: RequestOptions): Promise<{ snapshot: VuaviaReadSnapshot }>;
  getVuaviaProducts(
    query?: VuaviaProductsQuery,
    options?: RequestOptions,
  ): Promise<VuaviaPage<VuaviaProductMetadata>>;
  getVuaviaOrders(
    query?: { page?: number; size?: number },
    options?: RequestOptions,
  ): Promise<VuaviaPage<VuaviaOrderMetadata>>;
  getVuaviaOrder(id: number, options?: RequestOptions): Promise<VuaviaOrderMetadata>;
  getVuaviaReconciliation(
    query?: { page?: number; size?: number },
    options?: RequestOptions,
  ): Promise<VuaviaReconciliation[]>;
  refreshVuavia(
    endpoint: 'products' | 'balance' | 'orders',
    options?: RequestOptions,
  ): Promise<{ snapshot: VuaviaReadSnapshot }>;
  bindVuaviaReference(
    orderId: string,
    input: VuaviaBindReference,
    options?: RequestOptions,
  ): Promise<{ orderId: string; supplierOrderId: string; supplierPosts: 0 }>;
  getCatalogSyncRun(id: string, options?: RequestOptions): Promise<CatalogSyncRunDto>;
  getCatalogSyncRuns(options?: RequestOptions): Promise<CatalogSyncRunDto[]>;
  triggerCatalogSync(
    input: CatalogSyncInput,
    options?: RequestOptions,
  ): Promise<{ id: string; status: 'RUNNING' }>;
  getCatalogHealth(options?: RequestOptions): Promise<{
    botHealth: string;
    supplierHealth: string;
    lastSuccessfulSyncAt: string | null;
    latestRun?: CatalogSyncRunDto | null;
  }>;

  // Payments
  getPayments(
    query?: {
      page?: number;
      limit?: number;
      status?: string;
      search?: string;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
      from?: string;
      to?: string;
      dateField?: 'createdAt' | 'paidAt';
    },
    options?: RequestOptions,
  ): Promise<PaymentPage>;
  getPayment(id: string, options?: RequestOptions): Promise<AdminPaymentDetail>;
  getPaymentSummary(options?: RequestOptions): Promise<PaymentMetrics>;
  getPaymentHealth(options?: RequestOptions): Promise<PaymentHealth>;
  getPaymentReconciliation(
    query?: {
      page?: number;
      limit?: number;
      search?: string;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
      from?: string;
      to?: string;
      dateField?: 'createdAt' | 'paidAt';
    },
    options?: RequestOptions,
  ): Promise<PaymentPage>;

  // Fulfillment
  getFulfillments(
    query?: {
      page?: number;
      limit?: number;
      status?: string;
      search?: string;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
    },
    options?: RequestOptions,
  ): Promise<FulfillmentPage>;
  getFulfillment(id: string, options?: RequestOptions): Promise<FulfillmentDetail>;
  getFulfillmentHealth(options?: RequestOptions): Promise<FulfillmentHealth>;
  getFulfillmentMetrics(options?: RequestOptions): Promise<FulfillmentMetrics>;
  getFulfillmentReconciliation(
    query?: {
      page?: number;
      limit?: number;
      search?: string;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
    },
    options?: RequestOptions,
  ): Promise<FulfillmentPage>;
  manualReviewFulfillment(id: string, options?: RequestOptions): Promise<{ review: boolean }>;
  retryFulfillmentDelivery(id: string, options?: RequestOptions): Promise<{ queued: boolean }>;

  // Orders & Dashboard ()
  getOrders(
    query?: {
      publicCode?: string;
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
    },
    options?: RequestOptions,
  ): Promise<AdminOrderPage>;
  getOrder(id: string, options?: RequestOptions): Promise<AdminOrderDetail>;

  // Order Resolutions (P17)
  getOrderResolutions(
    query?: {
      status?: string;
      page?: number;
      limit?: number;
      overdue?: boolean;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
    },
    options?: RequestOptions,
  ): Promise<{ items: AdminOrderResolutionDto[]; page: number; limit: number; total: number }>;
  getOrderResolution(id: string, options?: RequestOptions): Promise<AdminOrderResolutionDto>;
  updateOrderResolution(
    id: string,
    action: RefundAdminAction,
    input: RefundAdminActionInput & { revision: number },
    options?: RequestOptions,
  ): Promise<AdminOrderResolutionDto>;

  // Customers ()
  getCustomers(
    query?: {
      page?: number;
      limit?: number;
      search?: string;
      from?: string;
      to?: string;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
    },
    options?: RequestOptions,
  ): Promise<AdminCustomerPage>;
  getCustomer(id: string, options?: RequestOptions): Promise<AdminCustomerDetail>;

  // Overview, Badges & Settings ()
  getBadges(options?: RequestOptions): Promise<AdminBadgesDto>;
  getOverview(
    query?: { from?: string; to?: string },
    options?: RequestOptions,
  ): Promise<AdminOverview>;
  getSettings(options?: RequestOptions): Promise<AdminSettingsDto>;
  updateSettings(patch: AdminSettingsPatch, options?: RequestOptions): Promise<AdminSettingsDto>;

  // Bot Content & Commands (P12)
  getBotContent(options?: RequestOptions): Promise<BotContentDto>;
  updateBotContent(patch: BotContentPatch, options?: RequestOptions): Promise<BotContentDto>;
  resetBotContent(reset: BotContentReset, options?: RequestOptions): Promise<BotContentDto>;
  previewBotContent(
    preview: BotContentPreview,
    options?: RequestOptions,
  ): Promise<{ example: true; label: string; parseMode: 'plain_text'; text: string }>;
  getBotCommands(options?: RequestOptions): Promise<BotCommandsDto>;
  syncBotCommands(input: { revision: number }, options?: RequestOptions): Promise<BotCommandsDto>;

  // Announcements (P05B)
  getAnnouncements(
    query?: {
      page?: number;
      limit?: number;
      status?: string;
      kind?: string;
      placement?: string;
      search?: string;
    },
    options?: RequestOptions,
  ): Promise<AnnouncementPage>;
  getAnnouncement(id: string, options?: RequestOptions): Promise<AdminAnnouncementDto>;
  createAnnouncement(
    input: AnnouncementInput,
    options?: RequestOptions,
  ): Promise<AdminAnnouncementDto>;
  updateAnnouncement(
    id: string,
    patch: AnnouncementPatch,
    options?: RequestOptions,
  ): Promise<AdminAnnouncementDto>;
  publishAnnouncement(id: string, options?: RequestOptions): Promise<AdminAnnouncementDto>;
  archiveAnnouncement(id: string, options?: RequestOptions): Promise<AdminAnnouncementDto>;

  // Discount Codes (P1)
  getDiscountCodes(query?: DiscountListQuery, options?: RequestOptions): Promise<DiscountPage>;
  getDiscountCode(id: string, options?: RequestOptions): Promise<AdminDiscountCode>;
  createDiscountCode(
    input: DiscountCodeInput,
    options?: RequestOptions,
  ): Promise<AdminDiscountCode>;
  updateDiscountCode(
    id: string,
    input: { revision: number; rules: DiscountCodeInput },
    options?: RequestOptions,
  ): Promise<AdminDiscountCode>;
  patchDiscountCode(
    id: string,
    input: { revision: number; isActive?: boolean; visibility?: 'PUBLIC' | 'PRIVATE' },
    options?: RequestOptions,
  ): Promise<AdminDiscountCode>;
}

/* -------------------------------------------------------------------------- */
/*                    BACKEND DATA PROVIDER                   */
/* -------------------------------------------------------------------------- */

export class LiveAdminDataProvider implements AdminDataProvider {
  private readonly client: AdminQueryClient;

  constructor(csrfToken?: string | null) {
    this.client = new AdminQueryClient({ csrfToken });
  }

  // Catalog
  async getCatalogCategories(
    queryOrOptions?: { supplierId?: CatalogSupplierId } | RequestOptions,
    options?: RequestOptions,
  ): Promise<CatalogCategory[]> {
    const query = queryOrOptions && 'supplierId' in queryOrOptions ? queryOrOptions : undefined;
    const requestOptions = options ?? (queryOrOptions as RequestOptions | undefined);
    const suffix = query?.supplierId ? `?supplierId=${encodeURIComponent(query.supplierId)}` : '';
    return this.client.request<CatalogCategory[]>(`catalog/categories${suffix}`, {
      signal: requestOptions?.signal,
    });
  }

  async getCatalogSupplierIds(): Promise<CatalogSupplierId[]> {
    return this.client.request<CatalogSupplierId[]>('catalog/suppliers');
  }

  async getCatalogProducts(
    query?: {
      page?: number;
      limit?: number;
      search?: string;
      categoryId?: string;
      status?: string;
      sort?: 'default' | 'price_desc' | 'price_asc' | 'profit_desc' | 'stock_desc';
      supplierId?: CatalogSupplierId;
    },
    options?: RequestOptions,
  ): Promise<CatalogProductPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.search) sp.set('search', query.search);
    if (query?.categoryId) sp.set('categoryId', query.categoryId);
    if (query?.status && query.status !== 'ALL') sp.set('status', query.status);
    if (query?.sort && query.sort !== 'default') sp.set('sort', query.sort);
    if (query?.supplierId) sp.set('supplierId', query.supplierId);

    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.client.request<CatalogProductPage>(`catalog/products${q}`, {
      signal: options?.signal,
    });
  }

  async getCatalogProductStats(
    queryOrOptions?: CatalogScopeQuery | RequestOptions,
    options?: RequestOptions,
  ): Promise<CatalogProductStatsDto> {
    const query = queryOrOptions as CatalogScopeQuery | undefined;
    const requestOptions = options ?? (queryOrOptions as RequestOptions | undefined);
    const sp = new URLSearchParams();
    for (const key of ['supplierId', 'search', 'categoryId'] as const)
      if (query?.[key] !== undefined) sp.set(key, String(query[key]));
    const suffix = sp.toString() ? `?${sp}` : '';
    return this.client.request<CatalogProductStatsDto>(`catalog/products/stats${suffix}`, {
      signal: requestOptions?.signal,
    });
  }

  async getCatalogOffers(
    query?: CatalogOfferQuery,
    options?: RequestOptions,
  ): Promise<CatalogSourceOfferPage> {
    const sp = new URLSearchParams();
    for (const key of ['supplierId', 'search', 'imported', 'page', 'limit'] as const)
      if (query?.[key] !== undefined) sp.set(key, String(query[key]));
    const suffix = sp.toString() ? `?${sp}` : '';
    return this.client.request<CatalogSourceOfferPage>(`catalog/offers${suffix}`, {
      signal: options?.signal,
    });
  }
  async getSupplierIds(options?: RequestOptions): Promise<CatalogSupplierId[]> {
    return this.client.request<CatalogSupplierId[]>('catalog/suppliers', {
      signal: options?.signal,
    });
  }
  async getCatalogSupplierHealth(
    supplierId: CatalogSupplierId,
    options?: RequestOptions,
  ): Promise<CatalogSupplierHealth> {
    return this.client.request(`catalog/suppliers/${encodeURIComponent(supplierId)}/health`, {
      signal: options?.signal,
    });
  }
  async syncCatalogSupplier(
    supplierId: CatalogSupplierId,
    options?: RequestOptions,
  ): Promise<CatalogSupplierSyncResult> {
    return this.client.request(`catalog/suppliers/${encodeURIComponent(supplierId)}/sync`, {
      method: 'POST',
      body: '{}',
      signal: options?.signal,
    });
  }
  async setCanbosoSalesEnabled(
    enabled: boolean,
    options?: RequestOptions,
  ): Promise<import('@sumistore/contracts').CanbosoSalesControlDto> {
    return this.setSupplierSalesEnabled('canboso', enabled, options) as Promise<
      import('@sumistore/contracts').CanbosoSalesControlDto
    >;
  }
  async setSupplierSalesEnabled(
    supplierId: CatalogSupplierId,
    enabled: boolean,
    options?: RequestOptions,
    approval?: import('@sumistore/contracts').SupplierApproval,
  ): Promise<import('@sumistore/contracts').SupplierSalesControlDto> {
    return this.client.request(
      `catalog/suppliers/${encodeURIComponent(supplierId)}/sales`,
      {
        method: 'POST',
        body: JSON.stringify({
          action: enabled ? 'enable' : 'disable',
          ...(approval ? { approval } : {}),
        }),
        signal: options?.signal,
      },
      supplierId === 'vuavia' ? 150_000 : undefined,
    );
  }

  async getCatalogProduct(id: string, options?: RequestOptions): Promise<CatalogProductDto> {
    return this.client.request<CatalogProductDto>(`catalog/products/${id}`, {
      signal: options?.signal,
    });
  }

  async updateCatalogProduct(
    id: string,
    patch: CatalogProductPatch,
    options?: RequestOptions,
  ): Promise<CatalogProductDto> {
    const product = await this.client.request<CatalogProductDto>(`catalog/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
      signal: options?.signal,
    });
    if (
      !product ||
      product.id !== id ||
      !Number.isSafeInteger(product.version) ||
      typeof product.isPublished !== 'boolean' ||
      typeof product.title !== 'string' ||
      !(product.salePriceVnd === null || Number.isSafeInteger(product.salePriceVnd))
    ) {
      throw errorFromResponse({ code: 'MALFORMED_RESPONSE' }, 502);
    }
    return product;
  }

  async getSupplierWallet(options?: RequestOptions): Promise<CatalogWalletDto> {
    return this.client.request<CatalogWalletDto>('supplier/wallet', { signal: options?.signal });
  }

  async uploadCatalogProductImage(
    id: string,
    version: number,
    file: Blob,
    options?: RequestOptions,
  ): Promise<CatalogProductImageDto> {
    const data = await this.client.request<CatalogProductImageDto>(
      `catalog/products/${encodeURIComponent(id)}/website-image`,
      {
        method: 'PUT',
        headers: {
          'content-type': file.type || 'application/octet-stream',
          'if-match': `"${version}"`,
        },
        body: file,
        signal: options?.signal,
      },
    );
    catalogProductsQueryCache.clear();
    return data;
  }

  async removeCatalogProductImage(
    id: string,
    version: number,
    options?: RequestOptions,
  ): Promise<CatalogProductImageDto> {
    const data = await this.client.request<CatalogProductImageDto>(
      `catalog/products/${encodeURIComponent(id)}/website-image`,
      {
        method: 'DELETE',
        headers: { 'if-match': `"${version}"` },
        signal: options?.signal,
      },
    );
    catalogProductsQueryCache.clear();
    return data;
  }
  async refreshSupplierWallet(options?: RequestOptions): Promise<CatalogWalletDto> {
    return this.client.request<CatalogWalletDto>('supplier/wallet/refresh', {
      method: 'POST',
      body: '{}',
      signal: options?.signal,
    });
  }

  async getSupplierRead(
    supplierId: CatalogSupplierId,
    endpoint: SupplierAdminReadEndpoint,
    query: SupplierAdminReadQuery = {},
    options?: RequestOptions,
    orderId?: number,
  ): Promise<unknown> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query))
      if (value !== undefined) params.set(key, String(value));
    const result = supplierAdminReadPath(
      supplierId,
      endpoint,
      params,
      orderId === undefined ? undefined : String(orderId),
    );
    if ('error' in result) throw errorFromResponse({ code: result.error }, result.status);
    return this.client.request(result.path, { signal: options?.signal });
  }

  async getCanbosoProducts(
    query?: { page?: number; limit?: number },
    options?: RequestOptions,
  ): Promise<any> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return this.client.request(`suppliers/canboso/products${qs}`, { signal: options?.signal });
  }

  async getCanbosoBalance(options?: RequestOptions): Promise<CanbosoWalletResponse> {
    const response = await this.client.request<CanbosoWalletResponse>('suppliers/canboso/balance', {
      signal: options?.signal,
    });
    if (!isCanbosoWalletResponse(response))
      throw errorFromResponse({ code: 'MALFORMED_RESPONSE' }, 502);
    return response;
  }

  async getCanbosoOrders(
    query?: { page?: number; limit?: number },
    options?: RequestOptions,
  ): Promise<any> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return this.client.request(`suppliers/canboso/orders${qs}`, { signal: options?.signal });
  }

  async refreshCanboso(
    endpoint: 'balance',
    options?: RequestOptions,
  ): Promise<CanbosoWalletResponse>;
  async refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
    options?: RequestOptions,
  ): Promise<import('@sumistore/contracts').CanbosoReadResponse>;
  async refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
    options?: RequestOptions,
  ): Promise<import('@sumistore/contracts').CanbosoReadResponse> {
    const response = await this.client.request<import('@sumistore/contracts').CanbosoReadResponse>(
      'suppliers/canboso/refresh',
      {
        method: 'POST',
        body: JSON.stringify({ endpoint }),
        signal: options?.signal,
      },
    );
    if (endpoint === 'balance' && !isCanbosoWalletResponse(response))
      throw errorFromResponse({ code: 'MALFORMED_RESPONSE' }, 502);
    return response;
  }

  async getVuaviaStatus(options?: RequestOptions): Promise<VuaviaStatus> {
    return this.client.request<VuaviaStatus>('suppliers/vuavia/status', {
      signal: options?.signal,
    });
  }

  async getVuaviaBalance(options?: RequestOptions): Promise<{ snapshot: VuaviaReadSnapshot }> {
    return this.client.request<{ snapshot: VuaviaReadSnapshot }>('suppliers/vuavia/balance', {
      signal: options?.signal,
    });
  }

  async getVuaviaProducts(
    query?: VuaviaProductsQuery,
    options?: RequestOptions,
  ): Promise<VuaviaPage<VuaviaProductMetadata>> {
    const sp = new URLSearchParams();
    if (query?.page !== undefined) sp.set('page', String(query.page));
    if (query?.size !== undefined) sp.set('size', String(query.size));
    if (query?.q) sp.set('q', query.q);
    if (query?.categoryId !== undefined) sp.set('categoryId', String(query.categoryId));
    if (query?.sort) sp.set('sort', query.sort);
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return this.client.request<VuaviaPage<VuaviaProductMetadata>>(
      `suppliers/vuavia/products${qs}`,
      {
        signal: options?.signal,
      },
    );
  }

  async getVuaviaOrders(
    query?: { page?: number; size?: number },
    options?: RequestOptions,
  ): Promise<VuaviaPage<VuaviaOrderMetadata>> {
    const sp = new URLSearchParams();
    if (query?.page !== undefined) sp.set('page', String(query.page));
    if (query?.size !== undefined) sp.set('size', String(query.size));
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return this.client.request<VuaviaPage<VuaviaOrderMetadata>>(`suppliers/vuavia/orders${qs}`, {
      signal: options?.signal,
    });
  }

  async getVuaviaOrder(id: number, options?: RequestOptions): Promise<VuaviaOrderMetadata> {
    return this.client.request<VuaviaOrderMetadata>(`suppliers/vuavia/orders/${id}`, {
      signal: options?.signal,
    });
  }

  async getVuaviaReconciliation(
    query?: { page?: number; size?: number },
    options?: RequestOptions,
  ): Promise<VuaviaReconciliation[]> {
    const sp = new URLSearchParams();
    if (query?.page !== undefined) sp.set('page', String(query.page));
    if (query?.size !== undefined) sp.set('size', String(query.size));
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return this.client.request<VuaviaReconciliation[]>(`suppliers/vuavia/reconciliation${qs}`, {
      signal: options?.signal,
    });
  }

  async refreshVuavia(
    endpoint: 'products' | 'balance' | 'orders',
    options?: RequestOptions,
  ): Promise<{ snapshot: VuaviaReadSnapshot }> {
    return this.client.request<{ snapshot: VuaviaReadSnapshot }>('suppliers/vuavia/refresh', {
      method: 'POST',
      body: JSON.stringify({ endpoint }),
      signal: options?.signal,
    });
  }

  async bindVuaviaReference(
    orderId: string,
    input: VuaviaBindReference,
    options?: RequestOptions,
  ): Promise<{ orderId: string; supplierOrderId: string; supplierPosts: 0 }> {
    return this.client.request<{ orderId: string; supplierOrderId: string; supplierPosts: 0 }>(
      `suppliers/vuavia/reconciliation/${orderId}/reference`,
      {
        method: 'POST',
        body: JSON.stringify(input),
        signal: options?.signal,
      },
    );
  }

  async getCatalogSyncRun(id: string, options?: RequestOptions): Promise<CatalogSyncRunDto> {
    return this.client.request<CatalogSyncRunDto>(`catalog/sync-runs/${id}`, {
      signal: options?.signal,
    });
  }
  async getCatalogSyncRuns(options?: RequestOptions): Promise<CatalogSyncRunDto[]> {
    return this.client.request<CatalogSyncRunDto[]>('catalog/sync-runs', {
      signal: options?.signal,
    });
  }

  async triggerCatalogSync(
    input: CatalogSyncInput,
    options?: RequestOptions,
  ): Promise<{ id: string; status: 'RUNNING' }> {
    return this.client.request<{ id: string; status: 'RUNNING' }>('catalog/sync-runs', {
      method: 'POST',
      body: JSON.stringify(input),
      signal: options?.signal,
    });
  }

  async getCatalogHealth(options?: RequestOptions): Promise<{
    botHealth: string;
    supplierHealth: string;
    lastSuccessfulSyncAt: string | null;
    latestRun?: CatalogSyncRunDto | null;
  }> {
    return this.client.request<{
      botHealth: string;
      supplierHealth: string;
      lastSuccessfulSyncAt: string | null;
      latestRun?: CatalogSyncRunDto | null;
    }>('catalog/health', { signal: options?.signal });
  }

  // Payments
  async getPayments(
    query?: {
      page?: number;
      limit?: number;
      status?: string;
      search?: string;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
      from?: string;
      to?: string;
      dateField?: 'createdAt' | 'paidAt';
    },
    options?: RequestOptions,
  ): Promise<PaymentPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.status && query.status !== 'ALL') sp.set('status', query.status);
    if (query?.search) sp.set('search', query.search);
    if (query?.channel) sp.set('channel', query.channel);
    if (query?.from) sp.set('from', query.from);
    if (query?.to) sp.set('to', query.to);
    if (query?.dateField) sp.set('dateField', query.dateField);

    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.client.request<PaymentPage>(`payments${q}`, { signal: options?.signal });
  }

  async getPayment(id: string, options?: RequestOptions): Promise<AdminPaymentDetail> {
    return this.client.request<AdminPaymentDetail>(`payments/${id}`, { signal: options?.signal });
  }

  async getPaymentSummary(options?: RequestOptions): Promise<PaymentMetrics> {
    return this.client.request<PaymentMetrics>('payments/summary', { signal: options?.signal });
  }

  async getPaymentHealth(options?: RequestOptions): Promise<PaymentHealth> {
    return this.client.request<PaymentHealth>('payments/health', { signal: options?.signal });
  }

  async getPaymentReconciliation(
    query?: {
      page?: number;
      limit?: number;
      search?: string;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
      from?: string;
      to?: string;
      dateField?: 'createdAt' | 'paidAt';
    },
    options?: RequestOptions,
  ): Promise<PaymentPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.search) sp.set('search', query.search);
    if (query?.channel) sp.set('channel', query.channel);
    if (query?.from) sp.set('from', query.from);
    if (query?.to) sp.set('to', query.to);
    if (query?.dateField) sp.set('dateField', query.dateField);
    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.client.request<PaymentPage>(`payments/reconciliation${q}`, {
      signal: options?.signal,
    });
  }

  // Fulfillment
  async getFulfillments(
    query?: {
      page?: number;
      limit?: number;
      status?: string;
      search?: string;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
    },
    options?: RequestOptions,
  ): Promise<FulfillmentPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.status && query.status !== 'ALL') sp.set('status', query.status);
    if (query?.search?.trim()) sp.set('search', query.search.trim());
    if (query?.channel) sp.set('channel', query.channel);

    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.client.request<FulfillmentPage>(`fulfillment${q}`, { signal: options?.signal });
  }

  async getFulfillment(id: string, options?: RequestOptions): Promise<FulfillmentDetail> {
    return this.client.request<FulfillmentDetail>(`fulfillment/${id}`, { signal: options?.signal });
  }

  async getFulfillmentHealth(options?: RequestOptions): Promise<FulfillmentHealth> {
    return this.client.request<FulfillmentHealth>('fulfillment/health', {
      signal: options?.signal,
    });
  }

  async getFulfillmentMetrics(options?: RequestOptions): Promise<FulfillmentMetrics> {
    return this.client.request<FulfillmentMetrics>('fulfillment/metrics', {
      signal: options?.signal,
    });
  }

  async getFulfillmentReconciliation(
    query?: {
      page?: number;
      limit?: number;
      search?: string;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
    },
    options?: RequestOptions,
  ): Promise<FulfillmentPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.search?.trim()) sp.set('search', query.search.trim());
    if (query?.channel) sp.set('channel', query.channel);
    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.client.request<FulfillmentPage>(`fulfillment/reconciliation${q}`, {
      signal: options?.signal,
    });
  }

  async manualReviewFulfillment(
    id: string,
    options?: RequestOptions,
  ): Promise<{ review: boolean }> {
    return this.client.request<{ review: boolean }>(
      `fulfillment/${encodeURIComponent(id)}/manual-review`,
      {
        method: 'POST',
        body: JSON.stringify({}),
        signal: options?.signal,
      },
    );
  }

  async retryFulfillmentDelivery(
    id: string,
    options?: RequestOptions,
  ): Promise<{ queued: boolean }> {
    return this.client.request<{ queued: boolean }>(
      `fulfillment/${encodeURIComponent(id)}/retry-delivery`,
      {
        method: 'POST',
        body: JSON.stringify({}),
        signal: options?.signal,
      },
    );
  }

  // Orders ()
  async getOrders(
    query?: {
      publicCode?: string;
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
    },
    options?: RequestOptions,
  ): Promise<AdminOrderPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.status && query.status !== 'ALL') sp.set('status', query.status);
    if (query?.search) sp.set('search', query.search);
    if (query?.from) sp.set('from', query.from);
    if (query?.to) sp.set('to', query.to);
    if (query?.channel) sp.set('channel', query.channel);
    if (query?.dateField) sp.set('dateField', query.dateField);
    if (query?.sort) sp.set('sort', query.sort);
    if (query?.direction) sp.set('direction', query.direction);

    const exactQuery = new URLSearchParams(sp);
    if (query?.publicCode) exactQuery.set('publicCode', query.publicCode);
    return this.client.request<AdminOrderPage>(`orders${exactQuery.size ? `?${exactQuery}` : ''}`, {
      signal: options?.signal,
    });
  }

  async getOrder(id: string, options?: RequestOptions): Promise<AdminOrderDetail> {
    return this.client.request<AdminOrderDetail>(`orders/${id}`, { signal: options?.signal });
  }

  // Order Resolutions (P17)
  async getOrderResolutions(
    query?: {
      status?: string;
      page?: number;
      limit?: number;
      overdue?: boolean;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
    },
    options?: RequestOptions,
  ): Promise<{ items: AdminOrderResolutionDto[]; page: number; limit: number; total: number }> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.status && query.status !== 'ALL') sp.set('status', query.status);
    if (query?.overdue) sp.set('overdue', 'true');
    if (query?.channel) sp.set('channel', query.channel);

    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.client.request<{
      items: AdminOrderResolutionDto[];
      page: number;
      limit: number;
      total: number;
    }>(`order-resolutions${q}`, { signal: options?.signal });
  }

  async getOrderResolution(id: string, options?: RequestOptions): Promise<AdminOrderResolutionDto> {
    return this.client.request<AdminOrderResolutionDto>(
      `order-resolutions/${encodeURIComponent(id)}`,
      {
        signal: options?.signal,
      },
    );
  }

  async updateOrderResolution(
    id: string,
    action: RefundAdminAction,
    input: RefundAdminActionInput & { revision: number },
    options?: RequestOptions,
  ): Promise<AdminOrderResolutionDto> {
    return this.client.request<AdminOrderResolutionDto>(
      `order-resolutions/${encodeURIComponent(id)}/${encodeURIComponent(action)}`,
      {
        method: 'POST',
        body: JSON.stringify(input),
        signal: options?.signal,
      },
    );
  }

  // Customers ()
  async getCustomers(
    query?: {
      page?: number;
      limit?: number;
      search?: string;
      from?: string;
      to?: string;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
    },
    options?: RequestOptions,
  ): Promise<AdminCustomerPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.search) sp.set('search', query.search);
    if (query?.from) sp.set('from', query.from);
    if (query?.to) sp.set('to', query.to);
    if (query?.channel) sp.set('channel', query.channel);

    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.client.request<AdminCustomerPage>(`customers${q}`, { signal: options?.signal });
  }

  async getCustomer(id: string, options?: RequestOptions): Promise<AdminCustomerDetail> {
    return this.client.request<AdminCustomerDetail>(`customers/${id}`, { signal: options?.signal });
  }

  // Overview & Badges ()
  async getBadges(options?: RequestOptions): Promise<AdminBadgesDto> {
    const dto = await this.client.request<unknown>('badges', { signal: options?.signal });
    if (!isValidAdminBadgesDto(dto)) {
      throw new AdminApiError(
        'Không thể đọc số liệu thông báo điều hướng.',
        502,
        'ADMIN_INVALID_RESPONSE',
      );
    }
    return dto;
  }
  async getRevenueTimeline(
    range: import('@sumistore/contracts').OverviewTimelineRange,
    queryOrOptions?:
      { channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN' } | RequestOptions,
    maybeOptions?: RequestOptions,
  ): Promise<import('@sumistore/contracts').OverviewTimeline> {
    const query = queryOrOptions && 'channel' in queryOrOptions ? queryOrOptions : undefined;
    const options: RequestOptions | undefined = query
      ? maybeOptions
      : (queryOrOptions as RequestOptions | undefined);
    const sp = new URLSearchParams({ range });
    if (query?.channel) sp.set('channel', query.channel);
    return this.client.request(`overview/revenue-timeline?${sp.toString()}`, {
      signal: options?.signal,
    });
  }
  async getOverview(
    query?: { from?: string; to?: string },
    options?: RequestOptions,
  ): Promise<AdminOverview> {
    const sp = new URLSearchParams();
    if (query?.from) sp.set('from', query.from);
    if (query?.to) sp.set('to', query.to);
    const q = sp.toString() ? `?${sp.toString()}` : '';

    const dto = await this.client.request<AdminOverviewDto>(`overview${q}`, {
      signal: options?.signal,
    });
    const counts = [
      dto.orders?.total,
      dto.orders?.paid,
      dto.orders?.delivered,
      dto.orders?.attention,
      dto.paidAmountVnd?.live,
    ];
    if (
      counts.some((value) => !Number.isSafeInteger(value) || value < 0) ||
      ![dto.estimatedSupplierCostVnd, dto.estimatedGrossProfitVnd].every(
        (value) => value === null || Number.isSafeInteger(value),
      ) ||
      !dto.supplierBalance ||
      !['UNKNOWN', 'ONLINE', 'OFFLINE', 'DEGRADED'].includes(dto.workerState) ||
      !dto.dataUpdatedAt ||
      !Number.isFinite(Date.parse(dto.dataUpdatedAt))
    ) {
      throw new AdminApiError(
        'Không thể đọc số liệu tổng quan. Vui lòng thử lại.',
        502,
        'ADMIN_INVALID_RESPONSE',
      );
    }

    // Live revenue only per contract (test amounts are never added to live revenue)
    const liveRev = dto.paidAmountVnd.live;
    return {
      ordersToday: dto.orders.total,
      paidOrdersToday: dto.orders.paid,
      deliveredOrdersToday: dto.orders.delivered,
      attentionOrders: dto.orders.attention,
      revenueVnd: liveRev,
      supplierCostVnd: dto.estimatedSupplierCostVnd,
      grossProfitVnd: dto.estimatedGrossProfitVnd,
      supplierBalanceVnd: dto.supplierBalance.supplierBalanceVnd,
      supplierBalanceCheckedAt: dto.supplierBalance.supplierBalanceCheckedAt,
      isLowBalance: dto.supplierBalance.isLowBalance,
      botHealth: dto.workerState,
      dataUpdatedAt: dto.dataUpdatedAt,
    };
  }

  // Settings ()
  async getSettings(options?: RequestOptions): Promise<AdminSettingsDto> {
    return this.client.request<AdminSettingsDto>('settings', { signal: options?.signal });
  }
  async updateSettings(
    patch: AdminSettingsPatch,
    options?: RequestOptions,
  ): Promise<AdminSettingsDto> {
    const settings = await this.client.request<AdminSettingsDto>('settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
      signal: options?.signal,
    });
    if (
      !settings?.values ||
      typeof settings.values.salesMaintenance !== 'boolean' ||
      typeof settings.values.catalogSyncIntervalSeconds !== 'number' ||
      typeof settings.values.botPollingEnabled !== 'boolean'
    )
      throw errorFromResponse({ code: 'MALFORMED_RESPONSE' }, 502);
    return settings;
  }

  // Bot Content & Commands (P12)
  async getBotContent(options?: RequestOptions): Promise<BotContentDto> {
    return this.client.request<BotContentDto>('bot-content', { signal: options?.signal });
  }

  async updateBotContent(patch: BotContentPatch, options?: RequestOptions): Promise<BotContentDto> {
    return this.client.request<BotContentDto>('bot-content', {
      method: 'PATCH',
      body: JSON.stringify(patch),
      signal: options?.signal,
    });
  }

  async resetBotContent(reset: BotContentReset, options?: RequestOptions): Promise<BotContentDto> {
    return this.client.request<BotContentDto>('bot-content/reset', {
      method: 'POST',
      body: JSON.stringify(reset),
      signal: options?.signal,
    });
  }

  async previewBotContent(
    preview: BotContentPreview,
    options?: RequestOptions,
  ): Promise<{ example: true; label: string; parseMode: 'plain_text'; text: string }> {
    return this.client.request<{
      example: true;
      label: string;
      parseMode: 'plain_text';
      text: string;
    }>('bot-content/preview', {
      method: 'POST',
      body: JSON.stringify(preview),
      signal: options?.signal,
    });
  }

  async getBotCommands(options?: RequestOptions): Promise<BotCommandsDto> {
    return this.client.request<BotCommandsDto>('bot-commands', { signal: options?.signal });
  }

  async syncBotCommands(
    input: { revision: number },
    options?: RequestOptions,
  ): Promise<BotCommandsDto> {
    return this.client.request<BotCommandsDto>('bot-commands/sync', {
      method: 'POST',
      body: JSON.stringify(input),
      signal: options?.signal,
    });
  }

  // Announcements (P05B)
  async getAnnouncements(
    query?: {
      page?: number;
      limit?: number;
      status?: string;
      kind?: string;
      placement?: string;
      search?: string;
    },
    options?: RequestOptions,
  ): Promise<AnnouncementPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.status) sp.set('status', query.status);
    if (query?.kind) sp.set('kind', query.kind);
    if (query?.placement) sp.set('placement', query.placement);
    if (query?.search) sp.set('search', query.search);
    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.client.request<AnnouncementPage>(`announcements${q}`, {
      signal: options?.signal,
    });
  }

  async getAnnouncement(id: string, options?: RequestOptions): Promise<AdminAnnouncementDto> {
    return this.client.request<AdminAnnouncementDto>(`announcements/${encodeURIComponent(id)}`, {
      signal: options?.signal,
    });
  }

  async createAnnouncement(
    input: AnnouncementInput,
    options?: RequestOptions,
  ): Promise<AdminAnnouncementDto> {
    return this.client.request<AdminAnnouncementDto>('announcements', {
      method: 'POST',
      body: JSON.stringify(input),
      signal: options?.signal,
    });
  }

  async updateAnnouncement(
    id: string,
    patch: AnnouncementPatch,
    options?: RequestOptions,
  ): Promise<AdminAnnouncementDto> {
    return this.client.request<AdminAnnouncementDto>(`announcements/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
      signal: options?.signal,
    });
  }

  async publishAnnouncement(id: string, options?: RequestOptions): Promise<AdminAnnouncementDto> {
    return this.client.request<AdminAnnouncementDto>(
      `announcements/${encodeURIComponent(id)}/publish`,
      {
        method: 'POST',
        body: JSON.stringify({}),
        signal: options?.signal,
      },
    );
  }

  async archiveAnnouncement(id: string, options?: RequestOptions): Promise<AdminAnnouncementDto> {
    return this.client.request<AdminAnnouncementDto>(
      `announcements/${encodeURIComponent(id)}/archive`,
      {
        method: 'POST',
        body: JSON.stringify({}),
        signal: options?.signal,
      },
    );
  }

  // Discount Codes (P1)
  async getDiscountCodes(
    query?: DiscountListQuery,
    options?: RequestOptions,
  ): Promise<DiscountPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.visibility) sp.set('visibility', query.visibility);
    if (query?.active) sp.set('active', query.active);
    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.client.request<DiscountPage>(`discount-codes${q}`, {
      signal: options?.signal,
    });
  }

  async getDiscountCode(id: string, options?: RequestOptions): Promise<AdminDiscountCode> {
    return this.client.request<AdminDiscountCode>(`discount-codes/${encodeURIComponent(id)}`, {
      signal: options?.signal,
    });
  }

  async createDiscountCode(
    input: DiscountCodeInput,
    options?: RequestOptions,
  ): Promise<AdminDiscountCode> {
    return this.client.request<AdminDiscountCode>('discount-codes', {
      method: 'POST',
      body: JSON.stringify(input),
      signal: options?.signal,
    });
  }

  async updateDiscountCode(
    id: string,
    input: { revision: number; rules: DiscountCodeInput },
    options?: RequestOptions,
  ): Promise<AdminDiscountCode> {
    return this.client.request<AdminDiscountCode>(`discount-codes/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
      signal: options?.signal,
    });
  }

  async patchDiscountCode(
    id: string,
    input: { revision: number; isActive?: boolean; visibility?: 'PUBLIC' | 'PRIVATE' },
    options?: RequestOptions,
  ): Promise<AdminDiscountCode> {
    return this.client.request<AdminDiscountCode>(`discount-codes/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
      signal: options?.signal,
    });
  }
}

/* -------------------------------------------------------------------------- */
/*                               FACTORY HELPER                               */
/* -------------------------------------------------------------------------- */

export function getAdminDataProvider(
  _ignoredMode?: string,
  csrfToken?: string | null,
): AdminDataProvider {
  // Runtime always uses the live backend provider.
  return new LiveAdminDataProvider(csrfToken);
}
