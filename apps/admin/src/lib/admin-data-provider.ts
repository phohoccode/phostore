'use client';

import type {
  CatalogProductDto,
  CatalogWalletDto,
  CatalogSyncRunDto,
  PaymentPage,
  PaymentMetrics,
  PaymentHealth,
  AdminPaymentDetail,
  AdminPaymentListItem,
  FulfillmentPage,
  FulfillmentDetail,
  FulfillmentHealth,
  FulfillmentMetrics,
  FulfillmentView,
} from '@sumistore/contracts';

import {
  INITIAL_PRODUCTS,
  INITIAL_WALLET,
  INITIAL_ORDERS,
  INITIAL_PAYMENTS_SUMMARY,
  INITIAL_PAYMENTS,
  INITIAL_FULFILLMENT_ROWS,
  INITIAL_FULFILLMENT_SUMMARY,
  INITIAL_OVERVIEW,
} from './mock-dashboard';

import type { AdminOverview } from '@/types/dashboard-view';
import type { DataMode } from './auth-context';

/* -------------------------------------------------------------------------- */
/*                                ERROR TYPES                                 */
/* -------------------------------------------------------------------------- */

export class AdminApiError extends Error {
  public statusCode: number;
  public code: string;
  public requestId?: string;

  constructor(message: string, statusCode = 500, code = 'INTERNAL_ERROR', requestId?: string) {
    super(message);
    this.name = 'AdminApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.requestId = requestId;
  }
}

export class AdminAuthRequiredError extends AdminApiError {
  constructor(requestId?: string) {
    super('Phiên làm việc hết hạn hoặc chưa được xác thực (401). Vui lòng đăng nhập lại.', 401, 'admin_auth_required', requestId);
    this.name = 'AdminAuthRequiredError';
  }
}

export class AdminConflictError extends AdminApiError {
  constructor(code: 'STALE_PRODUCT_VERSION' | 'SYNC_ALREADY_RUNNING' | string, message: string, requestId?: string) {
    super(message, 409, code, requestId);
    this.name = 'AdminConflictError';
  }
}

export class AdminBackendUnavailableError extends AdminApiError {
  constructor(message = 'Không thể kết nối tới máy chủ backend (:3001). Vui lòng kiểm tra dịch vụ.') {
    super(message, 503, 'BACKEND_UNAVAILABLE');
    this.name = 'AdminBackendUnavailableError';
  }
}

/* -------------------------------------------------------------------------- */
/*                               SHARED SCHEMAS                               */
/* -------------------------------------------------------------------------- */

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
  getCatalogCategories(): Promise<CatalogCategory[]>;
  getCatalogProducts(query?: {
    page?: number;
    limit?: number;
    search?: string;
    categoryId?: string;
    status?: string;
  }): Promise<CatalogProductPage>;
  getCatalogProduct(id: string): Promise<CatalogProductDto>;
  updateCatalogProduct(id: string, patch: CatalogProductPatch): Promise<CatalogProductDto>;
  getSupplierWallet(): Promise<CatalogWalletDto>;
  getCatalogSyncRuns(): Promise<CatalogSyncRunDto[]>;
  getCatalogSyncRun(id: string): Promise<CatalogSyncRunDto>;
  triggerCatalogSync(input: CatalogSyncInput): Promise<{ id: string; status: 'RUNNING' }>;
  getCatalogHealth(): Promise<{ botHealth: string; supplierHealth: string; lastSuccessfulSyncAt: string | null }>;

  // Payments
  getPayments(query?: { page?: number; limit?: number; status?: string }): Promise<PaymentPage>;
  getPayment(id: string): Promise<AdminPaymentDetail>;
  getPaymentSummary(): Promise<PaymentMetrics>;
  getPaymentHealth(): Promise<PaymentHealth>;
  getPaymentReconciliation(query?: { page?: number; limit?: number }): Promise<PaymentPage>;

  // Fulfillment
  getFulfillments(query?: { page?: number; limit?: number; status?: string }): Promise<FulfillmentPage>;
  getFulfillment(id: string): Promise<FulfillmentDetail>;
  getFulfillmentHealth(): Promise<FulfillmentHealth>;
  getFulfillmentMetrics(): Promise<FulfillmentMetrics>;
  getFulfillmentReconciliation(query?: { page?: number; limit?: number }): Promise<FulfillmentPage>;

  // Orders & Dashboard
  getOrders(query?: { page?: number; limit?: number; status?: string }): Promise<{ items: any[]; total: number; page: number; limit: number }>;
  getOverview(): Promise<AdminOverview>;
}

/* -------------------------------------------------------------------------- */
/*                          LIVE BACKEND DATA PROVIDER                        */
/* -------------------------------------------------------------------------- */

export class LiveAdminDataProvider implements AdminDataProvider {
  private token: string | null;
  private basePath = '/api/admin';

  constructor(token?: string | null) {
    this.token = token || null;
  }

  private async fetchApi<T>(subPath: string, options: RequestInit = {}): Promise<T> {
    const headers = new Headers(options.headers || {});
    if (this.token) {
      headers.set('authorization', `Bearer ${this.token}`);
    }
    headers.set('content-type', 'application/json');

    const res = await fetch(`${this.basePath}/${subPath}`, {
      ...options,
      headers,
      cache: 'no-store',
    });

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
      if (res.status === 503 && code === 'BACKEND_UNAVAILABLE') {
        throw new AdminBackendUnavailableError(json?.error?.message);
      }

      throw new AdminApiError(
        json?.error?.message || `API lỗi mã ${res.status}: ${code}`,
        res.status,
        code,
        reqId
      );
    }

    return json?.data !== undefined ? (json.data as T) : (json as T);
  }

  // Catalog
  async getCatalogCategories(): Promise<CatalogCategory[]> {
    return this.fetchApi<CatalogCategory[]>('catalog/categories');
  }

  async getCatalogProducts(query?: {
    page?: number;
    limit?: number;
    search?: string;
    categoryId?: string;
    status?: string;
  }): Promise<CatalogProductPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.search) sp.set('search', query.search);
    if (query?.categoryId) sp.set('categoryId', query.categoryId);
    if (query?.status && query.status !== 'ALL') sp.set('status', query.status);

    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.fetchApi<CatalogProductPage>(`catalog/products${q}`);
  }

  async getCatalogProduct(id: string): Promise<CatalogProductDto> {
    return this.fetchApi<CatalogProductDto>(`catalog/products/${id}`);
  }

  async updateCatalogProduct(id: string, patch: CatalogProductPatch): Promise<CatalogProductDto> {
    return this.fetchApi<CatalogProductDto>(`catalog/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  }

  async getSupplierWallet(): Promise<CatalogWalletDto> {
    return this.fetchApi<CatalogWalletDto>('supplier/wallet');
  }

  async getCatalogSyncRuns(): Promise<CatalogSyncRunDto[]> {
    return this.fetchApi<CatalogSyncRunDto[]>('catalog/sync-runs');
  }

  async getCatalogSyncRun(id: string): Promise<CatalogSyncRunDto> {
    return this.fetchApi<CatalogSyncRunDto>(`catalog/sync-runs/${id}`);
  }

  async triggerCatalogSync(input: CatalogSyncInput): Promise<{ id: string; status: 'RUNNING' }> {
    return this.fetchApi<{ id: string; status: 'RUNNING' }>('catalog/sync-runs', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async getCatalogHealth(): Promise<{ botHealth: string; supplierHealth: string; lastSuccessfulSyncAt: string | null }> {
    return this.fetchApi<{ botHealth: string; supplierHealth: string; lastSuccessfulSyncAt: string | null }>('catalog/health');
  }

  // Payments
  async getPayments(query?: { page?: number; limit?: number; status?: string }): Promise<PaymentPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.status && query.status !== 'ALL') sp.set('status', query.status);

    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.fetchApi<PaymentPage>(`payments${q}`);
  }

  async getPayment(id: string): Promise<AdminPaymentDetail> {
    return this.fetchApi<AdminPaymentDetail>(`payments/${id}`);
  }

  async getPaymentSummary(): Promise<PaymentMetrics> {
    return this.fetchApi<PaymentMetrics>('payments/summary');
  }

  async getPaymentHealth(): Promise<PaymentHealth> {
    return this.fetchApi<PaymentHealth>('payments/health');
  }

  async getPaymentReconciliation(query?: { page?: number; limit?: number }): Promise<PaymentPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.fetchApi<PaymentPage>(`payments/reconciliation${q}`);
  }

  // Fulfillment
  async getFulfillments(query?: { page?: number; limit?: number; status?: string }): Promise<FulfillmentPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    if (query?.status && query.status !== 'ALL') sp.set('status', query.status);

    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.fetchApi<FulfillmentPage>(`fulfillment${q}`);
  }

  async getFulfillment(id: string): Promise<FulfillmentDetail> {
    return this.fetchApi<FulfillmentDetail>(`fulfillment/${id}`);
  }

  async getFulfillmentHealth(): Promise<FulfillmentHealth> {
    return this.fetchApi<FulfillmentHealth>('fulfillment/health');
  }

  async getFulfillmentMetrics(): Promise<FulfillmentMetrics> {
    return this.fetchApi<FulfillmentMetrics>('fulfillment/metrics');
  }

  async getFulfillmentReconciliation(query?: { page?: number; limit?: number }): Promise<FulfillmentPage> {
    const sp = new URLSearchParams();
    if (query?.page) sp.set('page', String(query.page));
    if (query?.limit) sp.set('limit', String(query.limit));
    const q = sp.toString() ? `?${sp.toString()}` : '';
    return this.fetchApi<FulfillmentPage>(`fulfillment/reconciliation${q}`);
  }

  // Orders & Dashboard
  async getOrders(query?: { page?: number; limit?: number; status?: string }): Promise<{ items: any[]; total: number; page: number; limit: number }> {
    return {
      items: [],
      total: 0,
      page: query?.page || 1,
      limit: query?.limit || 25,
    };
  }

  async getOverview(): Promise<AdminOverview> {
    const [wallet, paymentMetrics, fulfillmentMetrics, catHealth] = await Promise.allSettled([
      this.getSupplierWallet(),
      this.getPaymentSummary(),
      this.getFulfillmentMetrics(),
      this.getCatalogHealth(),
    ]);

    const walletData = wallet.status === 'fulfilled' ? wallet.value : null;
    const payData = paymentMetrics.status === 'fulfilled' ? paymentMetrics.value : null;
    const fulData = fulfillmentMetrics.status === 'fulfilled' ? fulfillmentMetrics.value : null;
    const catData = catHealth.status === 'fulfilled' ? catHealth.value : null;

    return {
      ordersToday: payData ? payData.paidCount : 0,
      paidOrdersToday: payData ? payData.paidCount : 0,
      deliveredOrdersToday: fulData ? fulData.deliveredCount : 0,
      attentionOrders: (payData?.reviewCount || 0) + (fulData?.reviewCount || 0),
      revenueVnd: payData ? payData.paidAmountVnd : 0,
      supplierCostVnd: 0,
      grossProfitVnd: payData ? payData.paidAmountVnd : 0,
      supplierBalanceVnd: walletData ? walletData.supplierBalanceVnd : null,
      supplierBalanceCheckedAt: walletData ? walletData.supplierBalanceCheckedAt : null,
      botHealth: (catData?.botHealth as any) || 'ONLINE',
      dataUpdatedAt: new Date().toISOString(),
    };
  }
}

/* -------------------------------------------------------------------------- */
/*                         MOCK DATA PROVIDER (FOR DEMO)                      */
/* -------------------------------------------------------------------------- */

const DEMO_CATEGORIES: CatalogCategory[] = [
  { id: 'cat-01', name: 'Telegram Stars', active: true, productCount: 4, lastSyncedAt: '2026-11-02T20:45:00+07:00' },
  { id: 'cat-02', name: 'Tài khoản Premium', active: true, productCount: 6, lastSyncedAt: '2026-11-02T20:45:00+07:00' },
];

export class MockAdminDataProvider implements AdminDataProvider {
  private localProducts: CatalogProductDto[];
  private localWallet: CatalogWalletDto;
  private localSyncRuns: CatalogSyncRunDto[];

  constructor() {
    this.localProducts = INITIAL_PRODUCTS.map((p, index) => ({
      id: p.id,
      title: p.title,
      description: p.description || null,
      categoryId: p.categoryName === 'Telegram Stars' ? 'cat-01' : 'cat-02',
      categoryName: p.categoryName,
      salePriceVnd: p.isPriceConfigured === false ? null : p.salePriceVnd,
      supplierCostVnd: p.supplierCostVnd,
      availableStock: p.availableStock,
      stockStatus: (p.availableStock ?? 0) > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
      status: p.status,
      isPublished: p.status === 'ACTIVE',
      effectiveSellable: p.status === 'ACTIVE' && p.isPriceConfigured !== false && (p.availableStock ?? 0) > 0,
      lastSyncedAt: p.lastSyncedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: 1,
      sortOrder: index,
      marginVnd: p.supplierCostVnd ? p.salePriceVnd - p.supplierCostVnd : null,
      marginBps: p.supplierCostVnd && p.salePriceVnd ? Math.round(((p.salePriceVnd - p.supplierCostVnd) / p.salePriceVnd) * 10000) : null,
      minimumMarginBps: 1500,
      warnings: p.marginWarning ? ['MARGIN_BELOW_MINIMUM'] : [],
      supplier: {
        externalId: `ext_${p.id}`,
        title: `Nguồn: ${p.title}`,
        description: null,
        active: true,
      },
    }));

    this.localWallet = {
      supplierBalanceVnd: INITIAL_WALLET.supplierBalanceVnd,
      supplierBalanceCheckedAt: INITIAL_WALLET.supplierBalanceCheckedAt,
      lowBalanceThresholdVnd: INITIAL_WALLET.lowBalanceThresholdVnd,
      isLowBalance: INITIAL_WALLET.isLowBalance,
      freshness: (INITIAL_WALLET.balanceFreshness?.toUpperCase() as any) || 'STALE',
      lastErrorCode: INITIAL_WALLET.errorNote || null,
      recentTransactions: [],
    };

    this.localSyncRuns = [
      {
        id: 'run-p06-001',
        kind: 'FULL',
        status: 'SUCCEEDED',
        startedAt: new Date(Date.now() - 3600000).toISOString(),
        completedAt: new Date(Date.now() - 3550000).toISOString(),
        pages: 5,
        productsSeen: 24,
        productsWritten: 24,
        categoriesSeen: 3,
        unavailableCount: 0,
        errorCode: null,
        durationMs: 50000,
      },
    ];
  }

  async getCatalogCategories(): Promise<CatalogCategory[]> {
    return DEMO_CATEGORIES;
  }

  async getCatalogProducts(query?: {
    page?: number;
    limit?: number;
    search?: string;
    categoryId?: string;
    status?: string;
  }): Promise<CatalogProductPage> {
    const page = query?.page || 1;
    const limit = query?.limit || 25;
    let filtered = [...this.localProducts];

    if (query?.search?.trim()) {
      const q = query.search.trim().toLowerCase();
      filtered = filtered.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          (p.description && p.description.toLowerCase().includes(q))
      );
    }

    if (query?.categoryId && query.categoryId !== 'ALL') {
      filtered = filtered.filter((p) => p.categoryId === query.categoryId);
    }

    if (query?.status && query.status !== 'ALL') {
      filtered = filtered.filter((p) => p.status === query.status);
    }

    const total = filtered.length;
    const startIndex = (page - 1) * limit;
    const items = filtered.slice(startIndex, startIndex + limit);

    return { items, page, limit, total };
  }

  async getCatalogProduct(id: string): Promise<CatalogProductDto> {
    const found = this.localProducts.find((p) => p.id === id);
    if (!found) {
      throw new AdminApiError(`Không tìm thấy sản phẩm ${id}`, 404, 'PRODUCT_NOT_FOUND');
    }
    return found;
  }

  async updateCatalogProduct(id: string, patch: CatalogProductPatch): Promise<CatalogProductDto> {
    const index = this.localProducts.findIndex((p) => p.id === id);
    if (index === -1) {
      throw new AdminApiError(`Không tìm thấy sản phẩm ${id}`, 404, 'PRODUCT_NOT_FOUND');
    }

    const current = this.localProducts[index];
    // Check version conflict
    if (patch.version !== current.version) {
      throw new AdminConflictError(
        'STALE_PRODUCT_VERSION',
        `Xung đột phiên bản: Sản phẩm đã được chỉnh sửa ở phiên khác (hiện tại version ${current.version}, gửi lên version ${patch.version}). Vui lòng tải lại dữ liệu mới nhất.`
      );
    }

    const updated: CatalogProductDto = {
      ...current,
      title: patch.title !== undefined ? patch.title : current.title,
      description: patch.description !== undefined ? patch.description : current.description,
      salePriceVnd: patch.salePriceVnd !== undefined ? patch.salePriceVnd : current.salePriceVnd,
      isPublished: patch.isPublished !== undefined ? patch.isPublished : current.isPublished,
      sortOrder: patch.sortOrder !== undefined ? patch.sortOrder : current.sortOrder,
      minimumMarginBps: patch.minimumMarginBps !== undefined ? patch.minimumMarginBps : current.minimumMarginBps,
      version: current.version + 1,
      updatedAt: new Date().toISOString(),
      effectiveSellable:
        (patch.isPublished !== undefined ? patch.isPublished : current.isPublished) &&
        (patch.salePriceVnd !== undefined ? patch.salePriceVnd : current.salePriceVnd) !== null &&
        (current.availableStock ?? 0) > 0,
    };

    this.localProducts[index] = updated;
    return updated;
  }

  async getSupplierWallet(): Promise<CatalogWalletDto> {
    return this.localWallet;
  }

  async getCatalogSyncRuns(): Promise<CatalogSyncRunDto[]> {
    return this.localSyncRuns;
  }

  async getCatalogSyncRun(id: string): Promise<CatalogSyncRunDto> {
    const run = this.localSyncRuns.find((r) => r.id === id);
    if (!run) {
      throw new AdminApiError(`Không tìm thấy phiên đồng bộ ${id}`, 404, 'SYNC_RUN_NOT_FOUND');
    }
    return run;
  }

  async triggerCatalogSync(input: CatalogSyncInput): Promise<{ id: string; status: 'RUNNING' }> {
    const runId = `run-sync-${Date.now()}`;
    const newRun: CatalogSyncRunDto = {
      id: runId,
      kind: input.kind,
      status: 'RUNNING',
      startedAt: new Date().toISOString(),
      completedAt: null,
      pages: 0,
      productsSeen: 0,
      productsWritten: 0,
      categoriesSeen: 0,
      unavailableCount: 0,
      errorCode: null,
      durationMs: null,
    };

    this.localSyncRuns.unshift(newRun);

    // Simulate completion after 3 seconds in demo
    setTimeout(() => {
      const idx = this.localSyncRuns.findIndex((r) => r.id === runId);
      if (idx !== -1) {
        this.localSyncRuns[idx] = {
          ...this.localSyncRuns[idx],
          status: 'SUCCEEDED',
          completedAt: new Date().toISOString(),
          pages: 3,
          productsSeen: 24,
          productsWritten: 24,
          categoriesSeen: 2,
          durationMs: 3200,
        };
      }
    }, 3000);

    return { id: runId, status: 'RUNNING' };
  }

  async getCatalogHealth(): Promise<{ botHealth: string; supplierHealth: string; lastSuccessfulSyncAt: string | null }> {
    return {
      botHealth: 'ONLINE',
      supplierHealth: 'STABLE',
      lastSuccessfulSyncAt: this.localSyncRuns[0]?.completedAt || null,
    };
  }

  // Payments
  async getPayments(query?: { page?: number; limit?: number; status?: string }): Promise<PaymentPage> {
    const page = query?.page || 1;
    const limit = query?.limit || 25;
    let filtered: AdminPaymentListItem[] = INITIAL_PAYMENTS.map((p) => ({
      id: p.id,
      token: `tok_${p.id.slice(0, 12)}`,
      publicCode: p.orderCode,
      title: p.productTitle,
      quantity: 1,
      amountVnd: p.amountVnd,
      expiresAt: p.expiresAt,
      status: (p.status === 'PAID'
        ? 'PAID'
        : p.status === 'PENDING_PAYMENT'
        ? 'PENDING'
        : p.status === 'PAYMENT_REVIEW'
        ? 'PAYMENT_REVIEW'
        : p.status === 'EXPIRED'
        ? 'EXPIRED'
        : 'FAILED') as any,
      mode: 'TEST' as const,
      policy: 'PLATFORM_COMPLIANCE_BLOCKED' as const,
      createdAt: p.createdAt,
      updatedAt: p.paidAt || p.createdAt,
    }));

    if (query?.status && query.status !== 'ALL') {
      filtered = filtered.filter((p) => p.status === query.status);
    }

    const total = filtered.length;
    const items = filtered.slice((page - 1) * limit, page * limit);

    return { items, page, limit, total };
  }

  async getPayment(id: string): Promise<AdminPaymentDetail> {
    const list = await this.getPayments({ limit: 100 });
    const item = list.items.find((p) => p.id === id) || list.items[0];
    return {
      ...item,
      purchaseBlocked: true,
      events: [
        {
          id: `evt_1_${id}`,
          kind: 'PAYMENT_INTENT_CREATED',
          previousStatus: null,
          nextStatus: 'PENDING',
          referenceHash: null,
          createdAt: item.createdAt,
        },
        {
          id: `evt_2_${id}`,
          kind: 'WEBHOOK_PROCESSED',
          previousStatus: 'PENDING',
          nextStatus: item.status,
          referenceHash: 'sha256:7f8a9b...',
          createdAt: item.updatedAt,
        },
      ],
    };
  }

  async getPaymentSummary(): Promise<PaymentMetrics> {
    return {
      currency: 'VND',
      mode: 'TEST',
      paidCount: INITIAL_PAYMENTS_SUMMARY.paidCount,
      paidAmountVnd: INITIAL_PAYMENTS_SUMMARY.totalCollectedVnd,
      reviewCount: INITIAL_PAYMENTS_SUMMARY.reviewCount,
    };
  }

  async getPaymentHealth(): Promise<PaymentHealth> {
    return {
      mode: 'TEST',
      policy: 'PLATFORM_COMPLIANCE_BLOCKED',
      liveEnabled: false,
      pendingInbox: INITIAL_PAYMENTS_SUMMARY.pendingCount,
      lastEventAt: '2026-11-02T22:30:00+07:00',
    };
  }

  async getPaymentReconciliation(query?: { page?: number; limit?: number }): Promise<PaymentPage> {
    return this.getPayments({ ...query, status: 'PAYMENT_REVIEW' });
  }

  // Fulfillment
  async getFulfillments(query?: { page?: number; limit?: number; status?: string }): Promise<FulfillmentPage> {
    const page = query?.page || 1;
    const limit = query?.limit || 25;
    let items: FulfillmentView[] = INITIAL_FULFILLMENT_ROWS.map((r) => ({
      orderId: r.id,
      publicCode: r.publicCode,
      productTitle: r.productTitle,
      quantity: r.quantity,
      paymentStatus: 'PAID',
      purchaseStatus: (r.purchaseState === 'QUEUED'
        ? 'QUEUED'
        : r.purchaseState === 'PURCHASING'
        ? 'PURCHASING'
        : r.purchaseState === 'CONFIRMED'
        ? r.deliveryState === 'DELIVERED'
          ? 'DELIVERED'
          : r.deliveryState === 'DELIVERY_FAILED'
          ? 'DELIVERY_FAILED'
          : r.deliveryState === 'DELIVERY_UNCERTAIN'
          ? 'DELIVERY_UNCERTAIN'
          : 'READY_TO_DELIVER'
        : r.purchaseState === 'RECONCILING'
        ? 'RECONCILING'
        : 'PURCHASE_FAILED') as any,
      safeReasonCode: r.safeReasonCode || null,
      supplierOrderRefRedacted: r.supplierRef ? r.supplierRef.slice(0, 16) : null,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      purchaseAttemptCount: r.attempts,
      deliveryAttemptCount: r.deliveryState === 'DELIVERED' ? 1 : 0,
      needsAttention: r.purchaseState === 'RECONCILING' || r.deliveryState === 'DELIVERY_FAILED' || r.deliveryState === 'DELIVERY_UNCERTAIN',
      mode: 'TEST',
    }));

    if (query?.status && query.status !== 'ALL') {
      items = items.filter((i) => i.purchaseStatus === query.status);
    }

    const total = items.length;
    return {
      items: items.slice((page - 1) * limit, page * limit),
      page,
      limit,
      total,
    };
  }

  async getFulfillment(id: string): Promise<FulfillmentDetail> {
    const page = await this.getFulfillments({ limit: 100 });
    const item = page.items.find((i) => i.orderId === id) || page.items[0];
    return {
      ...item,
      secretsRedacted: true,
      events: [
        {
          id: `ful_evt_1_${id}`,
          kind: 'PURCHASE_QUEUED',
          previousState: 'NOT_STARTED',
          nextState: 'QUEUED',
          reasonCode: null,
          referenceHash: null,
          createdAt: item.createdAt,
        },
        {
          id: `ful_evt_2_${id}`,
          kind: 'PURCHASE_ATTEMPT',
          previousState: 'QUEUED',
          nextState: item.purchaseStatus,
          reasonCode: item.safeReasonCode,
          referenceHash: item.supplierOrderRefRedacted,
          createdAt: item.updatedAt,
        },
      ],
    };
  }

  async getFulfillmentHealth(): Promise<FulfillmentHealth> {
    return {
      mode: 'TEST',
      livePurchaseEnabled: false,
      purchaseQueued: INITIAL_FULFILLMENT_SUMMARY.queuedCount,
      purchaseReconciling: 1,
      deliveryQueued: 1,
      deliveryUncertain: 1,
      lastEventAt: INITIAL_FULFILLMENT_ROWS[0]?.updatedAt || null,
    };
  }

  async getFulfillmentMetrics(): Promise<FulfillmentMetrics> {
    return {
      mode: 'TEST',
      purchasedCount: INITIAL_FULFILLMENT_SUMMARY.deliveredCount + 2,
      deliveredCount: INITIAL_FULFILLMENT_SUMMARY.deliveredCount,
      reviewCount: INITIAL_FULFILLMENT_SUMMARY.attentionCount,
      deliveryFailureCount: 1,
    };
  }

  async getFulfillmentReconciliation(query?: { page?: number; limit?: number }): Promise<FulfillmentPage> {
    const page = await this.getFulfillments(query);
    const filtered = page.items.filter((i) => i.needsAttention);
    return {
      items: filtered,
      page: page.page,
      limit: page.limit,
      total: filtered.length,
    };
  }

  // Orders & Dashboard
  async getOrders(query?: { page?: number; limit?: number; status?: string }): Promise<{ items: any[]; total: number; page: number; limit: number }> {
    const page = query?.page || 1;
    const limit = query?.limit || 25;
    let list = [...INITIAL_ORDERS];
    if (query?.status && query.status !== 'ALL') {
      list = list.filter((o) => o.status === query.status);
    }
    const total = list.length;
    return {
      items: list.slice((page - 1) * limit, page * limit),
      total,
      page,
      limit,
    };
  }

  async getOverview(): Promise<AdminOverview> {
    return INITIAL_OVERVIEW;
  }
}

/* -------------------------------------------------------------------------- */
/*                               FACTORY HELPER                               */
/* -------------------------------------------------------------------------- */

let cachedMockProvider: MockAdminDataProvider | null = null;

export function getAdminDataProvider(mode: DataMode, token?: string | null): AdminDataProvider {
  if (mode === 'LOCAL_REAL_READ') {
    return new LiveAdminDataProvider(token);
  }
  if (!cachedMockProvider) {
    cachedMockProvider = new MockAdminDataProvider();
  }
  return cachedMockProvider;
}
