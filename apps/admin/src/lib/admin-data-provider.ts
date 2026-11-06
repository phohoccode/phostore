'use client';

import { catalogPublishMessage, catalogPublishReasonCodes } from './catalog-publish-message';
import type {
  CatalogProductDto,
  CatalogWalletDto,
  CatalogSyncRunDto,
  CatalogProductStatsDto,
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
  AdminCustomerPage,
  AdminCustomerDetail,
  AdminOverviewDto,
  AdminSettingsDto,
  AdminSettingsPatch,
} from '@sumistore/contracts';

import type { AdminOverview } from '@/types/dashboard-view';

/* -------------------------------------------------------------------------- */
/*                                ERROR TYPES                                 */
/* -------------------------------------------------------------------------- */

export class AdminApiError extends Error {
  public statusCode: number;
  public code: string;
  public requestId?: string;
  public reasonCodes: string[];

  constructor(
    message: string,
    statusCode = 500,
    code = 'INTERNAL_ERROR',
    requestId?: string,
    reasonCodes: string[] = [],
  ) {
    super(message);
    this.name = 'AdminApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.requestId = requestId;
    this.reasonCodes = reasonCodes;
  }
}

export class AdminAuthRequiredError extends AdminApiError {
  constructor(requestId?: string) {
    super(
      'Phiên làm việc hết hạn hoặc chưa được xác thực (401). Vui lòng đăng nhập lại.',
      401,
      'ADMIN_AUTH_REQUIRED',
      requestId
    );
    this.name = 'AdminAuthRequiredError';
  }
}

export class AdminConflictError extends AdminApiError {
  constructor(code: 'STALE_PRODUCT_VERSION' | 'SYNC_ALREADY_RUNNING' | string, message: string, requestId?: string) {
    super(message, 409, code, requestId);
    this.name = 'AdminConflictError';
  }
}

export class AdminSupplierConsentMissingError extends AdminApiError {
  constructor(requestId?: string) {
    super(
      'Chưa cấu hình API Key nhà cung cấp hoặc chưa kích hoạt quyền đồng bộ (LIVE_READ_ONLY_CONSENT). Vui lòng cấu hình hệ thống hoặc liên hệ quản trị viên.',
      503,
      'SUPPLIER_CONFIG_OR_CONSENT_MISSING',
      requestId
    );
    this.name = 'AdminSupplierConsentMissingError';
  }
}

export class AdminBackendUnavailableError extends AdminApiError {
  constructor(message = 'Không thể kết nối tới máy chủ quản trị backend. Vui lòng kiểm tra dịch vụ.') {
    super(message, 503, 'BACKEND_UNAVAILABLE');
    this.name = 'AdminBackendUnavailableError';
  }
}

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
  // Catalog
  getCatalogCategories(options?: RequestOptions): Promise<CatalogCategory[]>;
  getCatalogProducts(
    query?: {
      page?: number;
      limit?: number;
      search?: string;
      categoryId?: string;
      status?: string;
      sort?: 'default' | 'price_desc' | 'price_asc' | 'profit_desc' | 'stock_desc';
    },
    options?: RequestOptions
  ): Promise<CatalogProductPage>;
  getCatalogProductStats(options?: RequestOptions): Promise<CatalogProductStatsDto>;
  getCatalogProduct(id: string, options?: RequestOptions): Promise<CatalogProductDto>;
  updateCatalogProduct(id: string, patch: CatalogProductPatch, options?: RequestOptions): Promise<CatalogProductDto>;
  getSupplierWallet(options?: RequestOptions): Promise<CatalogWalletDto>;
  getCatalogSyncRun(id: string, options?: RequestOptions): Promise<CatalogSyncRunDto>;
  getCatalogSyncRuns(options?: RequestOptions): Promise<CatalogSyncRunDto[]>;
  triggerCatalogSync(input: CatalogSyncInput, options?: RequestOptions): Promise<{ id: string; status: 'RUNNING' }>;
  getCatalogHealth(options?: RequestOptions): Promise<{ botHealth: string; supplierHealth: string; lastSuccessfulSyncAt: string | null; latestRun?: CatalogSyncRunDto | null }>;

  // Payments
  getPayments(query?: { page?: number; limit?: number; status?: string; search?: string }, options?: RequestOptions): Promise<PaymentPage>;
  getPayment(id: string, options?: RequestOptions): Promise<AdminPaymentDetail>;
  getPaymentSummary(options?: RequestOptions): Promise<PaymentMetrics>;
  getPaymentHealth(options?: RequestOptions): Promise<PaymentHealth>;
  getPaymentReconciliation(query?: { page?: number; limit?: number; search?: string }, options?: RequestOptions): Promise<PaymentPage>;

  // Fulfillment
  getFulfillments(query?: { page?: number; limit?: number; status?: string }, options?: RequestOptions): Promise<FulfillmentPage>;
  getFulfillment(id: string, options?: RequestOptions): Promise<FulfillmentDetail>;
  getFulfillmentHealth(options?: RequestOptions): Promise<FulfillmentHealth>;
  getFulfillmentMetrics(options?: RequestOptions): Promise<FulfillmentMetrics>;
  getFulfillmentReconciliation(query?: { page?: number; limit?: number }, options?: RequestOptions): Promise<FulfillmentPage>;

  // Orders & Dashboard ()
  getOrders(
    query?: {
      page?: number;
      limit?: number;
      status?: string;
      search?: string;
      from?: string;
      to?: string;
      sort?: 'createdAt' | 'amountVnd';
      direction?: 'asc' | 'desc';
    },
    options?: RequestOptions
  ): Promise<AdminOrderPage>;
  getOrder(id: string, options?: RequestOptions): Promise<AdminOrderDetail>;

  // Customers ()
  getCustomers(
    query?: {
      page?: number;
      limit?: number;
      search?: string;
      from?: string;
      to?: string;
    },
    options?: RequestOptions
  ): Promise<AdminCustomerPage>;
  getCustomer(id: string, options?: RequestOptions): Promise<AdminCustomerDetail>;

  // Overview & Settings ()
  getOverview(query?: { from?: string; to?: string }, options?: RequestOptions): Promise<AdminOverview>;
  getSettings(options?: RequestOptions): Promise<AdminSettingsDto>;
  updateSettings(patch: AdminSettingsPatch, options?: RequestOptions): Promise<AdminSettingsDto>;
}

/* -------------------------------------------------------------------------- */
/*                    BACKEND DATA PROVIDER                   */
/* -------------------------------------------------------------------------- */

export class LiveAdminDataProvider implements AdminDataProvider {
  private basePath = '/api/admin';
  private csrfToken: string | null = null;

  constructor(csrfToken?: string | null) {
    this.csrfToken = csrfToken || null;
  }

  private async fetchApi<T>(subPath: string, options: RequestInit = {}): Promise<T> {
    const headers = new Headers(options.headers || {});
    headers.set('content-type', 'application/json');
    headers.set('accept', 'application/json');

    // Attach CSRF token on mutation requests (POST / PATCH / PUT / DELETE)
    if (this.csrfToken && options.method && ['POST', 'PATCH', 'PUT', 'DELETE'].includes(options.method.toUpperCase())) {
      headers.set('x-csrf-token', this.csrfToken);
    }

    let res: Response;
    try {
      res = await fetch(`${this.basePath}/${subPath}`, {
        ...options,
        credentials: 'same-origin',
        headers,
        cache: 'no-store',
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }
      throw new AdminBackendUnavailableError('Không thể kết nối tới máy chủ backend. Vui lòng kiểm tra dịch vụ.');
    }

    const bodyText = await res.text();
    let json: any = null;
    try {
      json = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      // Non-json response
    }

    if (!res.ok) {
      const code = json?.error?.code || json?.error || 'UNKNOWN_ERROR';
      const reqId = json?.requestId;

      if (res.status === 401) {
        throw new AdminAuthRequiredError(reqId);
      }
      if (res.status === 409) {
        const msg =
          code === 'STALE_PRODUCT_VERSION'
            ? 'Xung đột phiên bản: Sản phẩm đã bị sửa đổi ở phiên khác. Vui lòng tải lại dữ liệu mới nhất trước khi lưu.'
            : code === 'SYNC_ALREADY_RUNNING'
            ? 'Đang có một tiến trình đồng bộ khác đang chạy. Vui lòng đợi hoàn tất.'
            : 'Xung đột dữ liệu phiên bản (409 Conflict).';
        throw new AdminConflictError(code, msg, reqId);
      }
      if (code === 'SUPPLIER_CONFIG_OR_CONSENT_MISSING') {
        throw new AdminSupplierConsentMissingError(reqId);
      }
      if (res.status === 422 && code === 'PUBLISH_VALIDATION_FAILED') {
        const reasons = catalogPublishReasonCodes(json?.error?.reasonCodes);
        throw new AdminApiError(catalogPublishMessage(reasons), res.status, code, reqId, reasons);
      }
      if (
        code === 'BACKEND_UNAVAILABLE' ||
        code === 'ADMIN_GATEWAY_ERROR' ||
        code === 'ADMIN_NETWORK_ERROR' ||
        code === 'ADMIN_DATA_UNAVAILABLE' ||
        code === 'ADMIN_READ_FAILED'
      ) {
        throw new AdminBackendUnavailableError(
          json?.error?.message || 'Dịch vụ backend hoặc cơ sở dữ liệu hiện không sẵn sàng. Vui lòng thử lại.'
        );
      }

      throw new AdminApiError(
        json?.error?.message || (res.status === 503 ? `Dịch vụ tạm thời không sẵn sàng: ${code}` : `API lỗi mã ${res.status}: ${code}`),
        res.status,
        code,
        reqId,
      );
    }

    return json?.data !== undefined ? (json.data as T) : (json as T);
  }

  // Catalog
  async getCatalogCategories(options?: RequestOptions): Promise<CatalogCategory[]> {
    return this.fetchApi<CatalogCategory[]>('catalog/categories', { signal: options?.signal });
  }

  async getCatalogProducts(
    query?: {
      page?: number;
      limit?: number;
      search?: string;
      categoryId?: string;
      status?: string;
      sort?: 'default' | 'price_desc' | 'price_asc' | 'profit_desc' | 'stock_desc';
    },
    options?: RequestOptions
  ): Promise<CatalogProductPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.search) sp.set('search', query.search);
    if (query?.categoryId) sp.set('categoryId', query.categoryId);
    if (query?.status && query.status !== 'ALL') sp.set('status', query.status);
    if (query?.sort && query.sort !== 'default') sp.set('sort', query.sort);

    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.fetchApi<CatalogProductPage>(`catalog/products${q}`, { signal: options?.signal });
  }

  async getCatalogProductStats(options?: RequestOptions): Promise<CatalogProductStatsDto> {
    return this.fetchApi<CatalogProductStatsDto>('catalog/products/stats', { signal: options?.signal });
  }

  async getCatalogProduct(id: string, options?: RequestOptions): Promise<CatalogProductDto> {
    return this.fetchApi<CatalogProductDto>(`catalog/products/${id}`, { signal: options?.signal });
  }

  async updateCatalogProduct(id: string, patch: CatalogProductPatch, options?: RequestOptions): Promise<CatalogProductDto> {
    return this.fetchApi<CatalogProductDto>(`catalog/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
      signal: options?.signal,
    });
  }

  async getSupplierWallet(options?: RequestOptions): Promise<CatalogWalletDto> {
    return this.fetchApi<CatalogWalletDto>('supplier/wallet', { signal: options?.signal });
  }

  async getCatalogSyncRun(id: string, options?: RequestOptions): Promise<CatalogSyncRunDto> {
    return this.fetchApi<CatalogSyncRunDto>(`catalog/sync-runs/${id}`, { signal: options?.signal });
  }
  async getCatalogSyncRuns(options?: RequestOptions): Promise<CatalogSyncRunDto[]> {
    return this.fetchApi<CatalogSyncRunDto[]>('catalog/sync-runs', { signal: options?.signal });
  }

  async triggerCatalogSync(input: CatalogSyncInput, options?: RequestOptions): Promise<{ id: string; status: 'RUNNING' }> {
    return this.fetchApi<{ id: string; status: 'RUNNING' }>('catalog/sync-runs', {
      method: 'POST',
      body: JSON.stringify(input),
      signal: options?.signal,
    });
  }

  async getCatalogHealth(options?: RequestOptions): Promise<{ botHealth: string; supplierHealth: string; lastSuccessfulSyncAt: string | null; latestRun?: CatalogSyncRunDto | null }> {
    return this.fetchApi<{ botHealth: string; supplierHealth: string; lastSuccessfulSyncAt: string | null; latestRun?: CatalogSyncRunDto | null }>('catalog/health', { signal: options?.signal });
  }

  // Payments
  async getPayments(query?: { page?: number; limit?: number; status?: string; search?: string }, options?: RequestOptions): Promise<PaymentPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.status && query.status !== 'ALL') sp.set('status', query.status);
    if (query?.search) sp.set('search', query.search);

    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.fetchApi<PaymentPage>(`payments${q}`, { signal: options?.signal });
  }

  async getPayment(id: string, options?: RequestOptions): Promise<AdminPaymentDetail> {
    return this.fetchApi<AdminPaymentDetail>(`payments/${id}`, { signal: options?.signal });
  }

  async getPaymentSummary(options?: RequestOptions): Promise<PaymentMetrics> {
    return this.fetchApi<PaymentMetrics>('payments/summary', { signal: options?.signal });
  }

  async getPaymentHealth(options?: RequestOptions): Promise<PaymentHealth> {
    return this.fetchApi<PaymentHealth>('payments/health', { signal: options?.signal });
  }

  async getPaymentReconciliation(query?: { page?: number; limit?: number; search?: string }, options?: RequestOptions): Promise<PaymentPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.search) sp.set('search', query.search);
    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.fetchApi<PaymentPage>(`payments/reconciliation${q}`, { signal: options?.signal });
  }

  // Fulfillment
  async getFulfillments(query?: { page?: number; limit?: number; status?: string }, options?: RequestOptions): Promise<FulfillmentPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.status && query.status !== 'ALL') sp.set('status', query.status);

    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.fetchApi<FulfillmentPage>(`fulfillment${q}`, { signal: options?.signal });
  }

  async getFulfillment(id: string, options?: RequestOptions): Promise<FulfillmentDetail> {
    return this.fetchApi<FulfillmentDetail>(`fulfillment/${id}`, { signal: options?.signal });
  }

  async getFulfillmentHealth(options?: RequestOptions): Promise<FulfillmentHealth> {
    return this.fetchApi<FulfillmentHealth>('fulfillment/health', { signal: options?.signal });
  }

  async getFulfillmentMetrics(options?: RequestOptions): Promise<FulfillmentMetrics> {
    return this.fetchApi<FulfillmentMetrics>('fulfillment/metrics', { signal: options?.signal });
  }

  async getFulfillmentReconciliation(query?: { page?: number; limit?: number }, options?: RequestOptions): Promise<FulfillmentPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.fetchApi<FulfillmentPage>(`fulfillment/reconciliation${q}`, { signal: options?.signal });
  }

  // Orders ()
  async getOrders(
    query?: {
      page?: number;
      limit?: number;
      status?: string;
      search?: string;
      from?: string;
      to?: string;
      sort?: 'createdAt' | 'amountVnd';
      direction?: 'asc' | 'desc';
    },
    options?: RequestOptions
  ): Promise<AdminOrderPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.status && query.status !== 'ALL') sp.set('status', query.status);
    if (query?.search) sp.set('search', query.search);
    if (query?.from) sp.set('from', query.from);
    if (query?.to) sp.set('to', query.to);
    if (query?.sort) sp.set('sort', query.sort);
    if (query?.direction) sp.set('direction', query.direction);

    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.fetchApi<AdminOrderPage>(`orders${q}`, { signal: options?.signal });
  }

  async getOrder(id: string, options?: RequestOptions): Promise<AdminOrderDetail> {
    return this.fetchApi<AdminOrderDetail>(`orders/${id}`, { signal: options?.signal });
  }

  // Customers ()
  async getCustomers(
    query?: {
      page?: number;
      limit?: number;
      search?: string;
      from?: string;
      to?: string;
    },
    options?: RequestOptions
  ): Promise<AdminCustomerPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.search) sp.set('search', query.search);
    if (query?.from) sp.set('from', query.from);
    if (query?.to) sp.set('to', query.to);

    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.fetchApi<AdminCustomerPage>(`customers${q}`, { signal: options?.signal });
  }

  async getCustomer(id: string, options?: RequestOptions): Promise<AdminCustomerDetail> {
    return this.fetchApi<AdminCustomerDetail>(`customers/${id}`, { signal: options?.signal });
  }

  // Overview ()
  async getOverview(query?: { from?: string; to?: string }, options?: RequestOptions): Promise<AdminOverview> {
    const sp = new URLSearchParams();
    if (query?.from) sp.set('from', query.from);
    if (query?.to) sp.set('to', query.to);
    const q = sp.toString() ? `?${sp.toString()}` : '';

    const dto = await this.fetchApi<AdminOverviewDto>(`overview${q}`, { signal: options?.signal });
    const counts = [dto.orders?.total, dto.orders?.paid, dto.orders?.delivered, dto.orders?.attention, dto.paidAmountVnd?.live];
    if (counts.some(value => !Number.isSafeInteger(value) || value < 0) ||
      ![dto.estimatedSupplierCostVnd, dto.estimatedGrossProfitVnd].every(value => value === null || Number.isSafeInteger(value)) ||
      !dto.supplierBalance || !['UNKNOWN', 'ONLINE', 'OFFLINE', 'DEGRADED'].includes(dto.workerState) ||
      !dto.dataUpdatedAt || !Number.isFinite(Date.parse(dto.dataUpdatedAt))) {
      throw new AdminApiError('Không thể đọc số liệu tổng quan. Vui lòng thử lại.', 502, 'ADMIN_INVALID_RESPONSE');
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
    return this.fetchApi<AdminSettingsDto>('settings', { signal: options?.signal });
  }
  async updateSettings(patch: AdminSettingsPatch, options?: RequestOptions): Promise<AdminSettingsDto> {
    return this.fetchApi<AdminSettingsDto>('settings', { method: 'PATCH', body: JSON.stringify(patch), signal: options?.signal });
  }
}

/* -------------------------------------------------------------------------- */
/*                               FACTORY HELPER                               */
/* -------------------------------------------------------------------------- */

export function getAdminDataProvider(_ignoredMode?: string, csrfToken?: string | null): AdminDataProvider {
  // Runtime always uses the live backend provider.
  return new LiveAdminDataProvider(csrfToken);
}
