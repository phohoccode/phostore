import { randomUUID } from 'node:crypto';
import type {
  VuaviaStatus,
  VuaviaReadSnapshot,
  VuaviaPage,
  VuaviaProductMetadata,
  VuaviaOrderMetadata,
  VuaviaProductsQuery,
  VuaviaReconciliation,
  VuaviaBindReference,
} from '@sumistore/contracts';
import type {
  AdminPaymentDetail,
  AdminCustomerDetail,
  AdminCustomerPage,
  AdminOrderDetail,
  AdminOrderPage,
  AdminOverviewDto,
  AdminSettingsDto,
  AdminSettingsPatch,
  CatalogCategoryDto,
  CatalogHealthDto,
  CatalogProductDto,
  CatalogProductImageDto,
  CatalogProductPage,
  CatalogProductStatsDto,
  CatalogSyncRunDto,
  CatalogWalletDto,
  CatalogSourceOfferPage,
  CatalogOfferQuery,
  CatalogScopeQuery,
  CatalogSupplierId,
  CatalogSupplierHealth,
  CatalogSupplierSyncResult,
  CanbosoWalletResponse,
  CanbosoReadResponse,
  FulfillmentDetail,
  FulfillmentHealth,
  FulfillmentMetrics,
  FulfillmentPage,
  FulfillmentStatus,
  PaymentHealth,
  PaymentMetrics,
  PaymentPage,
  PaymentStatus,
  AdminOrderResolutionDto,
  RefundAdminActionInput,
  AdminAnnouncementDto,
  AnnouncementInput,
  AnnouncementPatch,
  AnnouncementPage,
} from '@sumistore/contracts';
import {
  isSupplierId,
  supplierAdminReadPath,
  type SupplierAdminReadEndpoint,
  type SupplierAdminReadQuery,
} from '@sumistore/contracts';
import {
  createPerformanceTrace,
  measurePerformancePhase,
  performanceSummary,
  runWithPerformanceTrace,
} from '@sumistore/config';

export type AdminAccessToken = {
  accessToken: string;
  expiresAt?: number | undefined;
};
export type AdminSession = AdminAccessToken & {
  source: 'SERVER_SESSION';
};
/**
 * Adapter boundary for Next/Supabase SSR. Implement this with the framework's
 * HttpOnly cookie session reader; never put the access token in localStorage or
 * pass a service-role key here.
 */
export type AdminSessionSource = {
  getAccessToken(): Promise<AdminAccessToken | string | null>;
  refresh?(): Promise<AdminAccessToken | string | null>;
  signOut?(): Promise<void>;
};

export class AdminServerAuthError extends Error {
  readonly code = 'ADMIN_AUTH_REQUIRED';
  readonly statusCode = 401;
  constructor(readonly requestId: string | null = null) {
    super('ADMIN_AUTH_REQUIRED');
  }
}
export class AdminServerApiError extends Error {
  constructor(
    readonly code: string,
    readonly statusCode: number,
    readonly requestId: string | null,
    readonly reasonCodes: string[] = [],
    readonly retryAfterSeconds = 0,
  ) {
    super(code);
  }
}
export type CatalogProductQuery = {
  page?: number;
  limit?: number;
  search?: string;
  categoryId?: string;
  status?: CatalogProductDto['status'] | 'IN_STOCK' | 'UNPRICED' | 'ATTENTION';
  sort?: 'default' | 'price_desc' | 'price_asc' | 'profit_desc' | 'stock_desc';
  supplierId?: CatalogSupplierId;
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

const accessTokenPattern = /^[A-Za-z0-9._~-]{20,8192}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const safePathSegment = (value: string, label: string) => {
  if (!uuidPattern.test(value)) throw new AdminServerApiError(`INVALID_${label}`, 400, null);
  return value;
};
const safeResolutionAction = (value: string) => {
  if (
    ![
      'REVIEW',
      'RECONCILE',
      'PENDING_CONFIRMATION',
      'REFUNDED',
      'REJECTED',
      'RECORD_MANUAL_REFUND',
    ].includes(value)
  )
    throw new AdminServerApiError('INVALID_RESOLUTION_ACTION', 400, null);
  return value;
};
const normalizeSession = (value: AdminAccessToken | string | null): AdminSession | null => {
  if (value === null) return null;
  const session = typeof value === 'string' ? { accessToken: value } : value;
  if (!session || !accessTokenPattern.test(session.accessToken)) return null;
  return { ...session, source: 'SERVER_SESSION' };
};

export async function getAdminSession(source: AdminSessionSource): Promise<AdminSession | null> {
  return normalizeSession(await source.getAccessToken());
}
export async function requireAdmin(source: AdminSessionSource): Promise<AdminSession> {
  const session = await getAdminSession(source);
  if (!session) throw new AdminServerAuthError();
  return session;
}
export async function signOutAdmin(source: AdminSessionSource): Promise<void> {
  await source.signOut?.();
}

export type AdminServerClientOptions = {
  apiOrigin: string;
  session: AdminSessionSource;
  /** Correlation ID supplied by the BFF for a single request chain. */
  requestId?: string | undefined;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxGetRetries?: number;
};
type Envelope<T> = { data: T; requestId?: string };
type ErrorBody = {
  error?: { code?: unknown; reasonCodes?: unknown; retryAfterSeconds?: unknown } | string;
  requestId?: unknown;
};
const publishReasonCodes = new Set([
  'PRICE_REQUIRED',
  'COST_UNKNOWN',
  'MARGIN_BELOW_MINIMUM',
  'COST_INCREASE_REVIEW_REQUIRED',
  'SUPPLIER_DATA_STALE',
  'SUPPLIER_UNAVAILABLE',
  'STOCK_UNKNOWN',
  'OUT_OF_STOCK',
  'TITLE_APPROVAL_REQUIRED',
]);
function safePublishReasonCodes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is string => typeof item === 'string' && publishReasonCodes.has(item),
  );
}

function validateOrigin(origin: string): URL {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw new Error('ADMIN_API_ORIGIN_INVALID');
  }
  const local = new Set(['localhost', '127.0.0.1', '[::1]']);
  const composeApi = url.hostname === 'api' && url.port === '3001' && url.pathname === '/';
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && (local.has(url.hostname) || composeApi))
  )
    throw new Error('ADMIN_API_ORIGIN_MUST_BE_HTTPS');
  if (url.username || url.password || url.search || url.hash)
    throw new Error('ADMIN_API_ORIGIN_MUST_NOT_CONTAIN_CREDENTIALS');
  return new URL(url.origin + (url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '')));
}
function queryString(values: Record<string, string | number | boolean | null | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== null) query.set(key, String(value));
  const text = query.toString();
  return text ? `?${text}` : '';
}
function retryAfter(value: string | null): number {
  const seconds = value ? Number(value) : 0;
  return Number.isInteger(seconds) && seconds >= 0 && seconds <= 5 ? seconds * 1000 : 0;
}
function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}
async function sleep(ms: number) {
  if (ms > 0) await new Promise<void>((resolve) => setTimeout(resolve, ms));
}

export class AdminServerClient {
  private readonly origin: URL;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly maxGetRetries: number;
  constructor(private readonly options: AdminServerClientOptions) {
    this.origin = validateOrigin(options.apiOrigin);
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.maxGetRetries = options.maxGetRetries ?? 1;
    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 250 || this.timeoutMs > 30000)
      throw new Error('ADMIN_API_TIMEOUT_INVALID');
    if (!Number.isInteger(this.maxGetRetries) || this.maxGetRetries < 0 || this.maxGetRetries > 2)
      throw new Error('ADMIN_API_RETRY_INVALID');
    if (options.requestId !== undefined && !/^[A-Za-z0-9_-]{8,64}$/.test(options.requestId))
      throw new Error('ADMIN_REQUEST_ID_INVALID');
  }
  async getAdminSession() {
    return getAdminSession(this.options.session);
  }
  async requireAdmin(): Promise<AdminSession> {
    const session = await requireAdmin(this.options.session);
    // This GET is the backend membership/role check; local cookie presence is not authorization.
    await this.getCatalogHealth(session);
    return session;
  }
  async signOut() {
    return signOutAdmin(this.options.session);
  }
  private async request<T>(
    method: 'GET' | 'PATCH' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    session?: AdminSession,
    body?: unknown,
    timeoutMs = this.timeoutMs,
    raw?: { body?: Uint8Array; contentType?: string; ifMatch?: string },
  ): Promise<T> {
    const trace = createPerformanceTrace(this.options.requestId ?? randomUUID());
    try {
      return await runWithPerformanceTrace(trace, () =>
        measurePerformancePhase('bffApi', () =>
          this.requestInternal<T>(method, path, trace.correlationId, session, body, timeoutMs, raw),
        ),
      );
    } finally {
      console.info(
        JSON.stringify({
          service: 'admin-bff',
          event: 'request.completed',
          correlationId: trace.correlationId,
          ...performanceSummary(trace),
        }),
      );
    }
  }
  private async requestInternal<T>(
    method: 'GET' | 'PATCH' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    correlationId: string,
    session: AdminSession | undefined,
    body: unknown,
    timeoutMs: number,
    raw?: { body?: Uint8Array; contentType?: string; ifMatch?: string },
  ): Promise<T> {
    let current = session ?? (await requireAdmin(this.options.session));
    const url = new URL(path.replace(/^\//, ''), `${this.origin.toString().replace(/\/$/, '')}/`);
    const attempts = method === 'GET' ? this.maxGetRetries + 1 : 1;
    let refreshed = false;
    for (let attempt = 0; attempt < attempts; attempt++) {
      let response: Response;
      try {
        response = await this.fetchImpl(url, {
          method,
          redirect: 'error',
          cache: 'no-store',
          signal: AbortSignal.timeout(timeoutMs),
          headers: {
            accept: 'application/json',
            authorization: `Bearer ${current.accessToken}`,
            'x-request-id': correlationId,
            ...(raw?.contentType
              ? { 'content-type': raw.contentType }
              : body === undefined
                ? {}
                : { 'content-type': 'application/json' }),
            ...(raw?.ifMatch ? { 'if-match': raw.ifMatch } : {}),
          },
          ...(raw?.body !== undefined
            ? { body: new Uint8Array(raw.body) }
            : body === undefined
              ? {}
              : { body: JSON.stringify(body) }),
        });
      } catch {
        if (method === 'GET' && attempt + 1 < attempts) {
          await sleep(100 * (attempt + 1));
          continue;
        }
        throw new AdminServerApiError('ADMIN_NETWORK_ERROR', 503, null);
      }
      if (response.ok) {
        try {
          const candidate: unknown = await response.json();
          if (!candidate || typeof candidate !== 'object' || !('data' in candidate)) {
            const record =
              candidate && typeof candidate === 'object'
                ? (candidate as Record<string, unknown>)
                : {};
            const requestId = typeof record.requestId === 'string' ? record.requestId : null;
            throw new AdminServerApiError('ADMIN_INVALID_RESPONSE', 502, requestId);
          }
          return (candidate as Envelope<T>).data;
        } catch (error) {
          if (error instanceof AdminServerApiError) throw error;
          throw new AdminServerApiError('ADMIN_INVALID_RESPONSE', 502, null);
        }
      }
      if (
        response.status === 401 &&
        method === 'GET' &&
        !refreshed &&
        this.options.session.refresh
      ) {
        refreshed = true;
        const next = normalizeSession(await this.options.session.refresh());
        if (next) {
          current = next;
          continue;
        }
      }
      if (method === 'GET' && isRetryableStatus(response.status) && attempt + 1 < attempts) {
        await sleep(retryAfter(response.headers.get('retry-after')) || 100 * (attempt + 1));
        continue;
      }
      let parsed: ErrorBody = {};
      try {
        parsed = (await response.json()) as ErrorBody;
      } catch {
        /* Safe generic error below. */
      }
      const error = typeof parsed.error === 'string' ? parsed.error : parsed.error?.code;
      const reasonCodes =
        error === 'PUBLISH_VALIDATION_FAILED' &&
        typeof parsed.error === 'object' &&
        parsed.error !== null
          ? safePublishReasonCodes(parsed.error.reasonCodes)
          : [];
      const retryAfterSeconds =
        typeof parsed.error === 'object' &&
        parsed.error !== null &&
        typeof parsed.error.retryAfterSeconds === 'number' &&
        Number.isFinite(parsed.error.retryAfterSeconds)
          ? Math.max(0, Math.min(86400, Math.ceil(parsed.error.retryAfterSeconds)))
          : 0;
      if (response.status === 401)
        throw new AdminServerAuthError(
          typeof parsed.requestId === 'string' ? parsed.requestId : null,
        );
      throw new AdminServerApiError(
        typeof error === 'string' && /^[A-Z0-9_]{1,80}$/.test(error)
          ? error
          : 'ADMIN_REQUEST_FAILED',
        response.status,
        typeof parsed.requestId === 'string' ? parsed.requestId : null,
        reasonCodes,
        retryAfterSeconds,
      );
    }
    throw new AdminServerApiError('ADMIN_REQUEST_FAILED', 503, null);
  }
  private async get<T>(path: string): Promise<T> {
    return this.request('GET', path);
  }
  async getCatalogCategories(
    input: { supplierId?: CatalogSupplierId } = {},
  ): Promise<CatalogCategoryDto[]> {
    return this.get(`/admin/catalog/categories${queryString(input)}`);
  }
  async getCatalogOffers(input: CatalogOfferQuery = {}): Promise<CatalogSourceOfferPage> {
    return this.get(`/admin/catalog/offers${queryString(input)}`);
  }
  /** Registered supplier ids, sourced from the server-side registry (no client-side list). */
  async getSupplierIds(): Promise<CatalogSupplierId[]> {
    return this.get('/admin/catalog/suppliers');
  }
  async getCatalogSupplierHealth(supplierId: CatalogSupplierId): Promise<CatalogSupplierHealth> {
    // Shape check only; the server enforces registry membership fail-closed.
    if (!isSupplierId(supplierId)) throw new AdminServerApiError('INVALID_SUPPLIER_ID', 400, null);
    return this.get(`/admin/catalog/suppliers/${supplierId}/health`);
  }
  async syncCatalogSupplier(supplierId: CatalogSupplierId): Promise<CatalogSupplierSyncResult> {
    // Shape check only; the server enforces registry membership fail-closed.
    if (!isSupplierId(supplierId)) throw new AdminServerApiError('INVALID_SUPPLIER_ID', 400, null);
    return this.request(
      'POST',
      `/admin/catalog/suppliers/${supplierId}/sync`,
      undefined,
      {},
      supplierId === 'vuavia' ? 125000 : 30000,
    );
  }
  async setCanbosoSalesEnabled(
    enabled: boolean,
  ): Promise<import('@sumistore/contracts').CanbosoSalesControlDto> {
    return this.setSupplierSalesEnabled('canboso', enabled) as Promise<
      import('@sumistore/contracts').CanbosoSalesControlDto
    >;
  }
  async setSupplierSalesEnabled(
    supplierId: CatalogSupplierId,
    enabled: boolean,
    approval?: import('@sumistore/contracts').SupplierApproval,
  ): Promise<import('@sumistore/contracts').SupplierSalesControlDto> {
    return this.request(
      'POST',
      `/admin/catalog/suppliers/${supplierId}/sales`,
      undefined,
      { action: enabled ? 'enable' : 'disable', ...(approval ? { approval } : {}) },
      supplierId === 'vuavia' ? 145000 : 30000,
    );
  }
  async getCatalogProducts(input: CatalogProductQuery = {}): Promise<CatalogProductPage> {
    return this.get(`/admin/catalog/products${queryString(input)}`);
  }
  async getCatalogProductStats(input: CatalogScopeQuery = {}): Promise<CatalogProductStatsDto> {
    return this.get(`/admin/catalog/products/stats${queryString(input)}`);
  }
  async getCatalogProduct(id: string): Promise<CatalogProductDto> {
    return this.get(`/admin/catalog/products/${safePathSegment(id, 'PRODUCT_ID')}`);
  }
  async updateCatalogProduct(id: string, patch: CatalogProductPatch): Promise<CatalogProductDto> {
    if (!Number.isInteger(patch.version) || patch.version < 1)
      throw new AdminServerApiError('INVALID_PRODUCT_PATCH', 400, null);
    return this.request(
      'PATCH',
      `/admin/catalog/products/${safePathSegment(id, 'PRODUCT_ID')}`,
      undefined,
      patch,
    );
  }
  async uploadCatalogProductImage(
    id: string,
    version: number,
    bytes: Uint8Array,
    contentType: string,
  ): Promise<CatalogProductImageDto> {
    if (!Number.isInteger(version) || version < 1 || !bytes.length || !contentType)
      throw new AdminServerApiError('INVALID_PRODUCT_IMAGE_REQUEST', 400, null);
    return this.request(
      'PUT',
      `/admin/catalog/products/${safePathSegment(id, 'PRODUCT_ID')}/website-image`,
      undefined,
      undefined,
      30000,
      { body: bytes, contentType, ifMatch: `"${version}"` },
    );
  }
  async removeCatalogProductImage(id: string, version: number): Promise<CatalogProductImageDto> {
    if (!Number.isInteger(version) || version < 1)
      throw new AdminServerApiError('INVALID_PRODUCT_IMAGE_REQUEST', 400, null);
    return this.request(
      'DELETE',
      `/admin/catalog/products/${safePathSegment(id, 'PRODUCT_ID')}/website-image`,
      undefined,
      undefined,
      30000,
      { ifMatch: `"${version}"` },
    );
  }
  async startCatalogSync(input: CatalogSyncInput): Promise<CatalogSyncStart> {
    return this.request('POST', '/admin/catalog/sync-runs', undefined, input);
  }
  async getCatalogSyncRun(id: string): Promise<CatalogSyncRunDto> {
    return this.get<CatalogSyncRunDto>(
      `/admin/catalog/sync-runs/${safePathSegment(id, 'SYNC_ID')}`,
    );
  }
  async getCatalogSyncRuns(): Promise<CatalogSyncRunDto[]> {
    return this.get('/admin/catalog/sync-runs');
  }
  async getWallet(): Promise<CatalogWalletDto> {
    return this.get('/admin/supplier/wallet');
  }
  async refreshWallet(): Promise<CatalogWalletDto> {
    return this.request('POST', '/admin/supplier/wallet/refresh', undefined, {}, 30000);
  }
  async getCanbosoProducts(
    input: { page?: number; limit?: number } = {},
  ): Promise<CanbosoReadResponse> {
    return this.get(`/admin/suppliers/canboso/products${queryString(input)}`);
  }
  /** Read metadata for any supplier implementing the finite shared read contract. */
  async getSupplierRead<T = unknown>(
    supplierId: CatalogSupplierId,
    endpoint: SupplierAdminReadEndpoint,
    input: SupplierAdminReadQuery = {},
    orderId?: number,
  ): Promise<T> {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(input))
      if (value !== undefined) query.set(key, String(value));
    const result = supplierAdminReadPath(
      supplierId,
      endpoint,
      query,
      orderId === undefined ? undefined : String(orderId),
    );
    if ('error' in result) throw new AdminServerApiError(result.error, result.status, null);
    return this.get(`/admin/${result.path}`);
  }
  getVuaviaStatus(): Promise<VuaviaStatus> {
    return this.get('/admin/suppliers/vuavia/status');
  }
  getVuaviaBalance(): Promise<{ snapshot: VuaviaReadSnapshot }> {
    return this.get('/admin/suppliers/vuavia/balance');
  }
  getVuaviaProducts(input: VuaviaProductsQuery = {}): Promise<VuaviaPage<VuaviaProductMetadata>> {
    return this.get(`/admin/suppliers/vuavia/products${queryString(input)}`);
  }
  getVuaviaOrders(
    input: { page?: number; size?: number } = {},
  ): Promise<VuaviaPage<VuaviaOrderMetadata>> {
    return this.get(`/admin/suppliers/vuavia/orders${queryString(input)}`);
  }
  async getVuaviaOrder(id: number): Promise<VuaviaOrderMetadata> {
    if (!Number.isSafeInteger(id) || id < 1)
      throw new AdminServerApiError('INVALID_ORDER_ID', 400, null);
    return this.get(`/admin/suppliers/vuavia/orders/${id}`);
  }
  getVuaviaReconciliation(
    input: { page?: number; size?: number } = {},
  ): Promise<VuaviaReconciliation[]> {
    return this.get(`/admin/suppliers/vuavia/reconciliation${queryString(input)}`);
  }
  refreshVuavia(
    endpoint: 'products' | 'balance' | 'orders',
  ): Promise<{ snapshot: VuaviaReadSnapshot }> {
    return this.request('POST', '/admin/suppliers/vuavia/refresh', undefined, { endpoint }, 125000);
  }
  async bindVuaviaReference(
    orderId: string,
    input: VuaviaBindReference,
  ): Promise<{ orderId: string; supplierOrderId: string; supplierPosts: 0 }> {
    if (!/^[a-f0-9-]{36}$/i.test(orderId))
      throw new AdminServerApiError('INVALID_ORDER_ID', 400, null);
    return this.request(
      'POST',
      `/admin/suppliers/vuavia/reconciliation/${orderId}/reference`,
      undefined,
      input,
    );
  }
  async getCanbosoBalance(): Promise<CanbosoWalletResponse> {
    return this.get('/admin/suppliers/canboso/balance');
  }
  async getCanbosoOrders(
    input: { page?: number; limit?: number } = {},
  ): Promise<CanbosoReadResponse> {
    return this.get(`/admin/suppliers/canboso/orders${queryString(input)}`);
  }
  async refreshCanboso(endpoint: 'balance'): Promise<CanbosoWalletResponse>;
  async refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
  ): Promise<import('@sumistore/contracts').CanbosoReadResponse>;
  async refreshCanboso(
    endpoint: 'products' | 'balance' | 'orders',
  ): Promise<import('@sumistore/contracts').CanbosoReadResponse> {
    return this.request('POST', '/admin/suppliers/canboso/refresh', undefined, { endpoint }, 30000);
  }
  async getCatalogHealth(session?: AdminSession): Promise<CatalogHealthDto> {
    return this.request('GET', '/admin/catalog/health', session);
  }
  async listPayments(input: PaymentQuery = {}): Promise<PaymentPage> {
    return this.get(`/admin/payments${queryString(input)}`);
  }
  async getPayment(id: string): Promise<AdminPaymentDetail> {
    return this.get(`/admin/payments/${safePathSegment(id, 'PAYMENT_ID')}`);
  }
  async getPaymentHealth(): Promise<PaymentHealth> {
    return this.get('/admin/payments/health');
  }
  async getPaymentMetrics(): Promise<PaymentMetrics> {
    return this.get('/admin/payments/summary');
  }
  async getPaymentReconciliation(input: ReconciliationQuery = {}): Promise<PaymentPage> {
    return this.get(`/admin/payments/reconciliation${queryString(input)}`);
  }
  async listFulfillments(input: FulfillmentQuery = {}): Promise<FulfillmentPage> {
    return this.get(`/admin/fulfillment${queryString(input)}`);
  }
  async getFulfillment(id: string): Promise<FulfillmentDetail> {
    return this.get(`/admin/fulfillment/${safePathSegment(id, 'FULFILLMENT_ID')}`);
  }
  async manualReviewFulfillment(id: string): Promise<{ review: boolean }> {
    return this.request(
      'POST',
      `/admin/fulfillment/${safePathSegment(id, 'FULFILLMENT_ID')}/manual-review`,
      undefined,
      {},
    );
  }
  async retryFulfillmentDelivery(id: string): Promise<{ queued: boolean }> {
    return this.request(
      'POST',
      `/admin/fulfillment/${safePathSegment(id, 'FULFILLMENT_ID')}/retry-delivery`,
      undefined,
      {},
    );
  }
  async getFulfillmentHealth(): Promise<FulfillmentHealth> {
    return this.get('/admin/fulfillment/health');
  }
  async getFulfillmentMetrics(): Promise<FulfillmentMetrics> {
    return this.get('/admin/fulfillment/metrics');
  }
  async getFulfillmentReconciliation(input: ReconciliationQuery = {}): Promise<FulfillmentPage> {
    return this.get(`/admin/fulfillment/reconciliation${queryString(input)}`);
  }
  async listOrders(input: AdminOrderListQuery = {}): Promise<AdminOrderPage> {
    return this.get(`/admin/orders${queryString(input)}`);
  }
  async getOrder(id: string): Promise<AdminOrderDetail> {
    return this.get(`/admin/orders/${safePathSegment(id, 'ORDER_ID')}`);
  }
  async listOrderResolutions(
    input: {
      status?: string;
      page?: number;
      limit?: number;
      overdue?: boolean;
      channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN';
    } = {},
  ): Promise<{ items: AdminOrderResolutionDto[]; page: number; limit: number; total: number }> {
    return this.get(`/admin/order-resolutions${queryString(input)}`);
  }
  async getOrderResolution(id: string): Promise<AdminOrderResolutionDto> {
    return this.get(`/admin/order-resolutions/${safePathSegment(id, 'ORDER_ID')}`);
  }
  async updateOrderResolution(
    id: string,
    action: string,
    input: RefundAdminActionInput & { revision: number },
  ): Promise<AdminOrderResolutionDto> {
    return this.request(
      'POST',
      `/admin/order-resolutions/${safePathSegment(id, 'ORDER_ID')}/${safeResolutionAction(action)}`,
      undefined,
      input,
    );
  }
  async listCustomers(input: AdminCustomerListQuery = {}): Promise<AdminCustomerPage> {
    return this.get(`/admin/customers${queryString(input)}`);
  }
  async getCustomer(id: string): Promise<AdminCustomerDetail> {
    return this.get(`/admin/customers/${safePathSegment(id, 'CUSTOMER_ID')}`);
  }
  async getOverview(input: AdminOverviewQuery = {}): Promise<AdminOverviewDto> {
    return this.get(`/admin/overview${queryString(input)}`);
  }
  async getRevenueTimeline(
    range: string = 'today',
    channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN',
  ): Promise<import('@sumistore/contracts').OverviewTimeline> {
    return this.get(
      `/admin/overview/revenue-timeline${queryString({ range, ...(channel ? { channel } : {}) })}`,
    );
  }
  async getSettings(): Promise<AdminSettingsDto> {
    return this.get('/admin/settings');
  }
  async listAnnouncements(input: AdminAnnouncementQuery = {}): Promise<AnnouncementPage> {
    return this.get(`/admin/announcements${queryString(input)}`);
  }
  async listDiscountCodes(
    input: import('@sumistore/contracts').DiscountListQuery = {},
  ): Promise<import('@sumistore/contracts').DiscountPage> {
    return this.get(`/admin/discount-codes${queryString(input)}`);
  }
  async getDiscountCode(id: string): Promise<import('@sumistore/contracts').AdminDiscountCode> {
    return this.get(`/admin/discount-codes/${safePathSegment(id, 'DISCOUNT_ID')}`);
  }
  async createDiscountCode(
    input: import('@sumistore/contracts').DiscountCodeInput,
  ): Promise<import('@sumistore/contracts').AdminDiscountCode> {
    return this.request('POST', '/admin/discount-codes', undefined, input);
  }
  async updateDiscountCode(
    id: string,
    input: { revision: number; rules: import('@sumistore/contracts').DiscountCodeInput },
  ): Promise<import('@sumistore/contracts').AdminDiscountCode> {
    return this.request(
      'PUT',
      `/admin/discount-codes/${safePathSegment(id, 'DISCOUNT_ID')}`,
      undefined,
      input,
    );
  }
  async patchDiscountCode(
    id: string,
    input: { revision: number; isActive?: boolean; visibility?: 'PUBLIC' | 'PRIVATE' },
  ): Promise<import('@sumistore/contracts').AdminDiscountCode> {
    return this.request(
      'PATCH',
      `/admin/discount-codes/${safePathSegment(id, 'DISCOUNT_ID')}`,
      undefined,
      input,
    );
  }
  async getAnnouncement(id: string): Promise<AdminAnnouncementDto> {
    return this.get(`/admin/announcements/${safePathSegment(id, 'ANNOUNCEMENT_ID')}`);
  }
  async createAnnouncement(input: AnnouncementInput): Promise<AdminAnnouncementDto> {
    return this.request('POST', '/admin/announcements', undefined, input);
  }
  async updateAnnouncement(id: string, input: AnnouncementPatch): Promise<AdminAnnouncementDto> {
    return this.request(
      'PATCH',
      `/admin/announcements/${safePathSegment(id, 'ANNOUNCEMENT_ID')}`,
      undefined,
      input,
    );
  }
  async publishAnnouncement(id: string): Promise<AdminAnnouncementDto> {
    return this.request(
      'POST',
      `/admin/announcements/${safePathSegment(id, 'ANNOUNCEMENT_ID')}/publish`,
      undefined,
      {},
    );
  }
  async archiveAnnouncement(id: string): Promise<AdminAnnouncementDto> {
    return this.request(
      'POST',
      `/admin/announcements/${safePathSegment(id, 'ANNOUNCEMENT_ID')}/archive`,
      undefined,
      {},
    );
  }
  async getBotContent(): Promise<import('@sumistore/contracts').BotContentDto> {
    return this.get('/admin/bot-content');
  }
  async getBotCommands(): Promise<import('@sumistore/contracts').BotCommandsDto> {
    return this.get('/admin/bot-commands');
  }
  async updateBotContent(
    input: import('@sumistore/contracts').BotContentPatch,
  ): Promise<import('@sumistore/contracts').BotContentDto> {
    return this.request('PATCH', '/admin/bot-content', undefined, input);
  }
  async resetBotContent(
    input: import('@sumistore/contracts').BotContentReset,
  ): Promise<import('@sumistore/contracts').BotContentDto> {
    return this.request('POST', '/admin/bot-content/reset', undefined, input);
  }
  async previewBotContent(
    input: import('@sumistore/contracts').BotContentPreview,
  ): Promise<{ example: true; label: string; parseMode: 'plain_text'; text: string }> {
    return this.request('POST', '/admin/bot-content/preview', undefined, input);
  }
  async syncBotCommands(input: {
    revision: number;
  }): Promise<import('@sumistore/contracts').BotCommandsDto> {
    return this.request('POST', '/admin/bot-commands/sync', undefined, input, 30000);
  }
  async updateSettings(patch: AdminSettingsPatch): Promise<AdminSettingsDto> {
    if (typeof patch.salesMaintenance !== 'boolean')
      throw new AdminServerApiError('INVALID_SETTINGS_PATCH', 400, null);
    if (
      patch.catalogSyncIntervalSeconds !== undefined &&
      ![0, 300, 600, 900, 1800, 3600].includes(patch.catalogSyncIntervalSeconds)
    )
      throw new AdminServerApiError('INVALID_SETTINGS_PATCH', 400, null);
    for (const value of [patch.paymentEnabled, patch.purchaseEnabled, patch.botPollingEnabled])
      if (value !== undefined && typeof value !== 'boolean')
        throw new AdminServerApiError('INVALID_SETTINGS_PATCH', 400, null);
    return this.request('PATCH', '/admin/settings', undefined, patch);
  }
}

export function createAdminServerClient(options: AdminServerClientOptions): AdminServerClient {
  if (typeof window !== 'undefined') throw new Error('ADMIN_SERVER_ONLY');
  return new AdminServerClient(options);
}

export * from './session.js';
