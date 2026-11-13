import { NextRequest, NextResponse } from 'next/server';
import '@/lib/server/workspace-env';
import { randomUUID } from 'node:crypto';
import {
  AdminServerApiError,
  AdminServerAuthError,
  AdminSessionSecurityError,
} from '@sumistore/admin-server';
import type { CatalogSyncInput, CatalogProductPatch } from '@/lib/admin-data-provider';
import type { AdminSettingsPatch, RefundAdminActionInput } from '@sumistore/contracts';
import {
  authenticateAndEstablishSession,
  getAdminSessionManager,
  revokeSession,
  extractCookieHeader,
  getSession,
  getSessionCsrfToken,
} from '@/lib/server/session';
import { getAuthenticatedServerClient } from '@/lib/server/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 65536;

function errorResponse(
  status: number,
  code: string,
  requestId: string,
  extra?: { reasonCodes?: string[] },
): NextResponse {
  const headers = new Headers();
  headers.set('cache-control', 'no-store');
  headers.set('content-type', 'application/json');
  headers.set('x-request-id', requestId);

  return NextResponse.json(
    {
      error: { code, ...(extra?.reasonCodes?.length ? { reasonCodes: extra.reasonCodes } : {}) },
      requestId,
    },
    { status, headers }
  );
}

function successResponse<T>(data: T, requestId: string, extraHeaders?: HeadersInit): NextResponse {
  const headers = new Headers(extraHeaders);
  headers.set('cache-control', 'no-store');
  headers.set('content-type', 'application/json');
  headers.set('x-request-id', requestId);

  return NextResponse.json(
    {
      data,
      requestId,
    },
    { status: 200, headers }
  );
}

function getExpectedOrigin(request: NextRequest): string {
  const allowed = process.env.ADMIN_ALLOWED_ORIGINS;
  if (allowed) {
    const list = allowed.split(',').map((o) => o.trim());
    const reqOrigin = request.headers.get('origin');
    if (reqOrigin && list.includes(reqOrigin)) {
      return reqOrigin;
    }
    return list[0] || request.nextUrl.origin;
  }
  return request.nextUrl.origin;
}

function validateExactOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true; // Server-side / same-origin without origin header checked in protectMutation

  try {
    const originUrl = new URL(origin);
    const expected = getExpectedOrigin(request);
    const expectedUrl = new URL(expected);
    return originUrl.origin === expectedUrl.origin;
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest, { params }: { params: { path: string[] } }) {
  const requestId = randomUUID();
  const path = params.path;

  // 1. Chặn browser-supplied Authorization header
  if (request.headers.get('authorization')) {
    return errorResponse(400, 'BROWSER_AUTHORIZATION_PROHIBITED', requestId);
  }

  // 2. Chặn path traversal & ký tự bất thường
  if (path.some((seg) => seg.includes('..') || seg.includes('/') || seg.includes('\\'))) {
    return errorResponse(400, 'INVALID_PATH_TRAVERSAL', requestId);
  }

  const routeKey = path.join('/');

  // 3. Auth session route (cho phép kiểm tra trạng thái session và nạp CSRF token)
  if (routeKey === 'auth/session') {
    try {
      const session = await getSession(request);
      if (!session) {
        return successResponse({ authenticated: false }, requestId);
      }
      const csrfToken = await getSessionCsrfToken(request);
      return successResponse(
        {
          authenticated: true,
          csrfToken: csrfToken || undefined,
          user: {
            subject: session.subject,
            role: session.role,
          },
        },
        requestId
      );
    } catch {
      return errorResponse(503, 'AUTH_DATABASE_UNAVAILABLE', requestId);
    }
  }

  // 4. Các route dữ liệu yêu cầu xác thực phiên server
  try {
    const { client, session } = await getAuthenticatedServerClient(request, requestId);
    const searchParams = request.nextUrl.searchParams;

    // --- CATALOG ROUTES ---
    if (routeKey === 'catalog/categories') {
      const data = await client.getCatalogCategories();
      return successResponse(data, requestId);
    }

    if (routeKey === 'catalog/products') {
      const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
      const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
      const search = searchParams.get('search') || undefined;
      const categoryId = searchParams.get('categoryId') || undefined;
      const status = searchParams.get('status') as any;
      const sort = searchParams.get('sort') as any;

      const data = await client.getCatalogProducts({ page, limit, search, categoryId, status, sort });
      return successResponse(data, requestId);
    }

    if (routeKey === 'catalog/products/stats') {
      const data = await client.getCatalogProductStats();
      return successResponse(data, requestId);
    }

    if (path[0] === 'catalog' && path[1] === 'products' && path.length === 3) {
      const id = path[2];
      if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_PRODUCT_ID', requestId);
      const data = await client.getCatalogProduct(id);
      return successResponse(data, requestId);
    }

    if (routeKey === 'catalog/sync-runs') {
      const data = await client.getCatalogSyncRuns();
      return successResponse(data, requestId);
    }

    if (path[0] === 'catalog' && path[1] === 'sync-runs' && path.length === 3) {
      const id = path[2];
      if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_SYNC_ID', requestId);
      const data = await client.getCatalogSyncRun(id);
      return successResponse(data, requestId);
    }

    if (routeKey === 'catalog/health') {
      const data = await client.getCatalogHealth();
      return successResponse(data, requestId);
    }

    if (routeKey === 'supplier/wallet') {
      const data = await client.getWallet();
      return successResponse(data, requestId);
    }

    // --- PAYMENTS ROUTES ---
    if (routeKey === 'payments') {
      const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
      const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
      const status = searchParams.get('status') as any;
      const search = searchParams.get('search') || undefined;

      const data = await client.listPayments({ page, limit, status, search });
      return successResponse(data, requestId);
    }

    if (routeKey === 'payments/summary') {
      const data = await client.getPaymentMetrics();
      return successResponse(data, requestId);
    }

    if (routeKey === 'payments/health') {
      const data = await client.getPaymentHealth();
      return successResponse(data, requestId);
    }

    if (routeKey === 'payments/reconciliation') {
      const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
      const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
      const search = searchParams.get('search') || undefined;

      const data = await client.getPaymentReconciliation({ page, limit, search });
      return successResponse(data, requestId);
    }

    if (path[0] === 'payments' && path.length === 2 && path[1] !== 'summary' && path[1] !== 'health' && path[1] !== 'reconciliation') {
      const id = path[1];
      if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_PAYMENT_ID', requestId);
      const data = await client.getPayment(id);
      return successResponse(data, requestId);
    }

    // --- FULFILLMENT ROUTES ---
    if (routeKey === 'fulfillment') {
      const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
      const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
      const status = searchParams.get('status') as any;
      const search = searchParams.get('search') || undefined;

      const data = await client.listFulfillments({ page, limit, status, search });
      return successResponse(data, requestId);
    }

    if (routeKey === 'fulfillment/health') {
      const data = await client.getFulfillmentHealth();
      return successResponse(data, requestId);
    }

    if (routeKey === 'fulfillment/metrics') {
      const data = await client.getFulfillmentMetrics();
      return successResponse(data, requestId);
    }

    if (routeKey === 'fulfillment/reconciliation') {
      const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
      const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
      const search = searchParams.get('search') || undefined;

      const data = await client.getFulfillmentReconciliation({ page, limit, search });
      return successResponse(data, requestId);
    }

    if (path[0] === 'fulfillment' && path.length === 2 && path[1] !== 'health' && path[1] !== 'metrics' && path[1] !== 'reconciliation') {
      const id = path[1];
      if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_FULFILLMENT_ID', requestId);
      const data = await client.getFulfillment(id);
      return successResponse(data, requestId);
    }

    // --- ORDERS ROUTES (P07) ---
    if (routeKey === 'orders') {
      const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
      const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
      const status = searchParams.get('status') || undefined;
      const search = searchParams.get('search') || undefined;
      const from = searchParams.get('from') || undefined;
      const to = searchParams.get('to') || undefined;
      const channel = searchParams.get('channel') as 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN' | undefined;
      const dateField = searchParams.get('dateField') as 'createdAt' | 'paidAt' | undefined;
      const sort = searchParams.get('sort') as 'createdAt' | 'amountVnd' | undefined;
      const direction = searchParams.get('direction') as 'asc' | 'desc' | undefined;

      const publicCode = searchParams.get('publicCode') || undefined;
      const data = await client.listOrders({ page, limit, status, search, publicCode, from, to, channel, dateField, sort, direction });
      return successResponse(data, requestId);
    }

    if (path[0] === 'orders' && path.length === 2) {
      const id = path[1];
      if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_ORDER_ID', requestId);
      const data = await client.getOrder(id);
      return successResponse(data, requestId);
    }

    if (routeKey === 'order-resolutions') {
      const status = searchParams.get('status') || undefined;
      const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
      const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
      const overdueValue = searchParams.get('overdue');
      if (overdueValue !== null && overdueValue !== 'true' && overdueValue !== 'false') return errorResponse(400, 'INVALID_QUERY', requestId);
      const overdue = overdueValue === 'true' ? true : undefined;
      return successResponse(await client.listOrderResolutions({ status, page, limit, overdue }), requestId);
    }
    if (path[0] === 'order-resolutions' && path.length === 2) {
      if (!uuidPattern.test(path[1])) return errorResponse(400, 'INVALID_ORDER_ID', requestId);
      return successResponse(await client.getOrderResolution(path[1]), requestId);
    }

    // --- CUSTOMERS ROUTES (P07) ---
    if (routeKey === 'customers') {
      const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
      const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
      const search = searchParams.get('search') || undefined;
      const from = searchParams.get('from') || undefined;
      const to = searchParams.get('to') || undefined;

      const data = await client.listCustomers({ page, limit, search, from, to });
      return successResponse(data, requestId);
    }

    if (path[0] === 'customers' && path.length === 2) {
      const id = path[1];
      if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_CUSTOMER_ID', requestId);
      const data = await client.getCustomer(id);
      return successResponse(data, requestId);
    }

    // --- BADGES ROUTE ---
    if (routeKey === 'badges') {
      const [ordersRes, paymentsRes, fulfillmentRes, walletRes] = await Promise.allSettled([
        client.listOrders({ status: 'ATTENTION', limit: 1 }),
        client.getPaymentMetrics(),
        client.getFulfillmentMetrics(),
        client.getWallet(),
      ]);

      const results = [ordersRes, paymentsRes, fulfillmentRes, walletRes];
      for (const result of results) {
        if (result.status === 'rejected') {
          const err = result.reason;
          if (
            err instanceof AdminServerAuthError ||
            err instanceof AdminSessionSecurityError
          ) {
            throw err;
          }
        }
      }

      if (results.every((result) => result.status === 'rejected')) {
        throw (ordersRes as PromiseRejectedResult).reason;
      }

      return successResponse(
        {
          attentionCount: ordersRes.status === 'fulfilled' ? ordersRes.value.total : null,
          paymentReviewCount:
            paymentsRes.status === 'fulfilled' ? paymentsRes.value.reviewCount : null,
          fulfillmentAttentionCount:
            fulfillmentRes.status === 'fulfilled' ? fulfillmentRes.value.reviewCount : null,
          isLowBalance:
            walletRes.status === 'fulfilled' ? walletRes.value.isLowBalance === true : null,
        },
        requestId,
      );
    }

    // --- OVERVIEW ROUTE (P07) ---
    if (routeKey === 'overview/revenue-timeline') {
      if (Array.from(searchParams.keys()).some(key => key !== 'range')) return errorResponse(400, 'INVALID_QUERY', requestId);
      const data = await client.getRevenueTimeline(searchParams.get('range') ?? 'today');
      return successResponse(data, requestId);
    }
    if (routeKey === 'overview') {
      const from = searchParams.get('from') || undefined;
      const to = searchParams.get('to') || undefined;

      const data = await client.getOverview({ from, to });
      return successResponse(data, requestId);
    }

    // --- SETTINGS ROUTE (P07) ---
    if (routeKey === 'bot-content') return successResponse(await client.getBotContent(), requestId);
    if (routeKey === 'bot-commands') return successResponse(await client.getBotCommands(), requestId);
    if (routeKey === 'settings') {
      const data = await client.getSettings();
      return successResponse(data, requestId);
    }

    // Không nằm trong danh mục allowlist -> 404
    return errorResponse(404, 'ADMIN_ROUTE_NOT_FOUND', requestId);
  } catch (err: unknown) {
    if (err instanceof AdminServerAuthError || (err instanceof AdminSessionSecurityError && err.code.startsWith('SESSION_'))) {
      return errorResponse(401, 'ADMIN_AUTH_REQUIRED', requestId);
    }
    if (err instanceof AdminSessionSecurityError) {
      return errorResponse(403, err.code, requestId);
    }
    if (err instanceof AdminServerApiError) {
      return errorResponse(err.statusCode, err.code, requestId);
    }
    return errorResponse(503, 'ADMIN_GATEWAY_ERROR', requestId);
  }
}

export async function POST(request: NextRequest, { params }: { params: { path: string[] } }) {
  const requestId = randomUUID();
  const path = params.path;
  const routeKey = path.join('/');

  // 1. Chặn browser Authorization header
  if (request.headers.get('authorization')) {
    return errorResponse(400, 'BROWSER_AUTHORIZATION_PROHIBITED', requestId);
  }

  // 2. Chặn traversal
  if (path.some((seg) => seg.includes('..') || seg.includes('/') || seg.includes('\\'))) {
    return errorResponse(400, 'INVALID_PATH_TRAVERSAL', requestId);
  }

  // 3. Body size validation
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return errorResponse(413, 'BODY_TOO_LARGE', requestId);
  }

  // --- AUTH LOGIN ---
  if (routeKey === 'auth/login') {
    // Check Origin
    if (!validateExactOrigin(request)) {
      return errorResponse(403, 'ORIGIN_INVALID', requestId);
    }

    try {
      const contentType = request.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      }

      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object') {
        return errorResponse(400, 'INVALID_REQUEST_BODY', requestId);
      }

      // G-01: Prohibit token injection from client
      if ('token' in body) {
        return errorResponse(400, 'TOKEN_INJECTION_PROHIBITED', requestId);
      }

      const { email, password, rememberMe } = body as { email?: unknown; password?: unknown; rememberMe?: unknown };
      if (typeof email !== 'string' || typeof password !== 'string') {
        return errorResponse(400, 'CREDENTIALS_REQUIRED', requestId);
      }

      if (rememberMe !== undefined && typeof rememberMe !== 'boolean') {
        return errorResponse(400, 'INVALID_SESSION_PREFERENCE', requestId);
      }
      const loginResult = await authenticateAndEstablishSession({ email, password, rememberMe });

      const responseHeaders = new Headers();
      responseHeaders.append('set-cookie', loginResult.sessionCookie);
      responseHeaders.append('set-cookie', loginResult.csrfCookie);

      return successResponse(
        {
          user: loginResult.user,
          csrfToken: loginResult.csrfToken,
          expiresAt: loginResult.expiresAt,
        },
        requestId,
        responseHeaders
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'AUTH_FAILED';
      const status =
        msg === 'INVALID_CREDENTIALS'
          ? 401
          : msg === 'ADMIN_ACCESS_DENIED'
          ? 403
          : msg === 'AUTH_PROVIDER_UNCONFIGURED' || msg === 'AUTH_PROVIDER_UNAVAILABLE' || msg === 'AUTH_PROVIDER_MALFORMED_RESPONSE' || msg === 'AUTH_DATABASE_UNAVAILABLE' || msg === 'BACKEND_MEMBERSHIP_CHECK_FAILED'
          ? 503
          : 400;
      return errorResponse(status, msg, requestId);
    }
  }

  // --- AUTH LOGOUT ---
  if (routeKey === 'auth/logout') {
    if (!validateExactOrigin(request)) {
      return errorResponse(403, 'ORIGIN_INVALID', requestId);
    }

    try {
      const expiredCookies = await revokeSession(request);
      const responseHeaders = new Headers();
      for (const cookie of expiredCookies) {
        responseHeaders.append('set-cookie', cookie);
      }
      return successResponse({ success: true }, requestId, responseHeaders);
    } catch {
      return errorResponse(503, 'AUTH_DATABASE_UNAVAILABLE', requestId);
    }
  }

  // --- MUTATION PROTECTION CHO CÁC ROUTE POST DỮ LIỆU ---
  try {
    const manager = getAdminSessionManager();
    const cookieHeader = extractCookieHeader(request);
    const csrfToken = request.headers.get('x-csrf-token');
    const origin = request.headers.get('origin');
    const expectedOrigin = getExpectedOrigin(request);

    // Bắt buộc xác thực phiên, Origin và CSRF
    await manager.protectMutation({
      cookieHeader,
      csrfToken,
      origin,
      expectedOrigin,
      method: 'POST',
    });

    const { client, session } = await getAuthenticatedServerClient(request, requestId);

    // POST /catalog/sync-runs
    if (routeKey === 'supplier/wallet/refresh') {
      return successResponse(await client.refreshWallet(), requestId);
    }
    if (['bot-content/reset', 'bot-content/preview', 'bot-commands/sync'].includes(routeKey)) {
      if (!(request.headers.get('content-type') || '').includes('application/json')) return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body = await request.json().catch(() => null);
      const data = routeKey === 'bot-content/reset' ? await client.resetBotContent(body)
        : routeKey === 'bot-content/preview' ? await client.previewBotContent(body) : await client.syncBotCommands(body);
      return successResponse(data, requestId);
    }
    if (routeKey === 'catalog/sync-runs') {
      const contentType = request.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      }

      const body = (await request.json().catch(() => ({}))) as CatalogSyncInput;
      if (!body || typeof body !== 'object' || !('kind' in body)) {
        return errorResponse(400, 'INVALID_SYNC_INPUT', requestId);
      }
      const data = await client.startCatalogSync(body);
      return successResponse(data, requestId);
    }

    // POST /fulfillment/:id/manual-review or /fulfillment/:id/retry-delivery (P15)
    if (
      path.length === 3 &&
      path[0] === 'fulfillment' &&
      (path[2] === 'manual-review' || path[2] === 'retry-delivery')
    ) {
      const id = path[1];
      if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_FULFILLMENT_ID', requestId);

      const action = path[2];
      const contentType = request.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body: unknown = await request.json().catch(() => null);
      if (typeof body !== 'object' || body === null || Array.isArray(body) || Object.keys(body).length > 0) {
        return errorResponse(400, 'INVALID_BODY', requestId);
      }

      const data = action === 'manual-review'
        ? await client.manualReviewFulfillment(id)
        : await client.retryFulfillmentDelivery(id);
      if (!data || (action === 'manual-review' ? !('review' in data) || data.review !== true : !('queued' in data) || data.queued !== true))
        return errorResponse(502, 'MALFORMED_RESPONSE', requestId);
      return successResponse(data, requestId);
    }
    if (path.length === 3 && path[0] === 'order-resolutions') {
      if (!uuidPattern.test(path[1]) || !['REVIEW','RECONCILE','PENDING_CONFIRMATION','REFUNDED','REJECTED','RECORD_MANUAL_REFUND'].includes(path[2])) return errorResponse(400, 'INVALID_RESOLUTION_ACTION', requestId);
      const contentType = request.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body)) return errorResponse(400, 'INVALID_BODY', requestId);
      const keys = Object.keys(body as Record<string, unknown>);
      if (keys.some((key) => !['revision', 'reference', 'hash', 'reason', 'amountVnd', 'method', 'transferredAt', 'confirmedTransferred'].includes(key))) return errorResponse(400, 'INVALID_BODY', requestId);
      return successResponse(await client.updateOrderResolution(path[1], path[2], body as RefundAdminActionInput & { revision: number }), requestId);
    }

    return errorResponse(404, 'ADMIN_ROUTE_NOT_FOUND', requestId);
  } catch (err: unknown) {
    if (err instanceof AdminServerAuthError || (err instanceof AdminSessionSecurityError && err.code.startsWith('SESSION_'))) {
      return errorResponse(401, 'ADMIN_AUTH_REQUIRED', requestId);
    }
    if (err instanceof AdminSessionSecurityError) {
      return errorResponse(403, err.code, requestId);
    }
    if (err instanceof AdminServerApiError) {
      return errorResponse(err.statusCode, err.code, requestId);
    }
    return errorResponse(503, 'ADMIN_GATEWAY_ERROR', requestId);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: { path: string[] } }) {
  const requestId = randomUUID();
  const path = params.path;

  // 1. Chặn browser Authorization header
  if (request.headers.get('authorization')) {
    return errorResponse(400, 'BROWSER_AUTHORIZATION_PROHIBITED', requestId);
  }

  // 2. Chặn traversal
  if (path.some((seg) => seg.includes('..') || seg.includes('/') || seg.includes('\\'))) {
    return errorResponse(400, 'INVALID_PATH_TRAVERSAL', requestId);
  }

  // 3. Body size validation
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return errorResponse(413, 'BODY_TOO_LARGE', requestId);
  }

  if (path.length === 1 && path[0] === 'bot-content') {
    try {
      await getAdminSessionManager().protectMutation({ cookieHeader: extractCookieHeader(request),
        csrfToken: request.headers.get('x-csrf-token'), origin: request.headers.get('origin'),
        expectedOrigin: getExpectedOrigin(request), method: 'PATCH' });
      if (!(request.headers.get('content-type') || '').includes('application/json')) return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body = await request.json().catch(() => null);
      const { client, session } = await getAuthenticatedServerClient(request, requestId);
      return successResponse(await client.updateBotContent(body), requestId);
    } catch (err) {
      if (err instanceof AdminServerAuthError || (err instanceof AdminSessionSecurityError && err.code.startsWith('SESSION_'))) return errorResponse(401, 'ADMIN_AUTH_REQUIRED', requestId);
      if (err instanceof AdminSessionSecurityError) return errorResponse(403, err.code, requestId);
      if (err instanceof AdminServerApiError) return errorResponse(err.statusCode, err.code, requestId);
      return errorResponse(503, 'ADMIN_GATEWAY_ERROR', requestId);
    }
  }
    // PATCH /settings
    if (path.length === 1 && path[0] === 'settings') {
      const manager = getAdminSessionManager();
      await manager.protectMutation({
        cookieHeader: extractCookieHeader(request),
        csrfToken: request.headers.get('x-csrf-token'),
        origin: request.headers.get('origin'),
        expectedOrigin: getExpectedOrigin(request),
        method: 'PATCH',
      });
      const contentType = request.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body = (await request.json().catch(() => ({}))) as AdminSettingsPatch;
      if (!body || typeof body.salesMaintenance !== 'boolean' || (body.catalogSyncIntervalSeconds !== undefined && (!Number.isInteger(body.catalogSyncIntervalSeconds) || ![0, 300, 600, 900, 1800, 3600].includes(body.catalogSyncIntervalSeconds)))) return errorResponse(400, 'INVALID_SETTINGS_PATCH', requestId);
      const { client, session } = await getAuthenticatedServerClient(request, requestId);
      const data = await client.updateSettings(body);
      return successResponse(data, requestId);
    }

    // PATCH /catalog/products/:id
  if (path[0] === 'catalog' && path[1] === 'products' && path.length === 3) {
    const id = path[2];
    if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_PRODUCT_ID', requestId);

    try {
      const manager = getAdminSessionManager();
      const cookieHeader = extractCookieHeader(request);
      const csrfToken = request.headers.get('x-csrf-token');
      const origin = request.headers.get('origin');
      const expectedOrigin = getExpectedOrigin(request);

      await manager.protectMutation({
        cookieHeader,
        csrfToken,
        origin,
        expectedOrigin,
        method: 'PATCH',
      });

      const contentType = request.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      }

      const body = (await request.json().catch(() => ({}))) as CatalogProductPatch;
      if (!body || typeof body.version !== 'number' || body.version < 1) {
        return errorResponse(400, 'INVALID_PRODUCT_PATCH_VERSION', requestId);
      }

      const { client, session } = await getAuthenticatedServerClient(request, requestId);
      const data = await client.updateCatalogProduct(id, body);
      return successResponse(data, requestId);
    } catch (err: unknown) {
      if (err instanceof AdminServerAuthError || (err instanceof AdminSessionSecurityError && err.code.startsWith('SESSION_'))) {
        return errorResponse(401, 'ADMIN_AUTH_REQUIRED', requestId);
      }
      if (err instanceof AdminSessionSecurityError) {
        return errorResponse(403, err.code, requestId);
      }
      if (err instanceof AdminServerApiError) {
        return errorResponse(err.statusCode, err.code, requestId, {
          reasonCodes: err.code === 'PUBLISH_VALIDATION_FAILED' ? err.reasonCodes : undefined,
        });
      }
      return errorResponse(503, 'ADMIN_GATEWAY_ERROR', requestId);
    }
  }

  return errorResponse(404, 'ADMIN_ROUTE_NOT_FOUND', requestId);
}

export async function DELETE() {
  const requestId = randomUUID();
  // Không có route xóa nào trong P07 Admin API
  return errorResponse(405, 'METHOD_NOT_ALLOWED', requestId);
}

export async function PUT() {
  const requestId = randomUUID();
  return errorResponse(405, 'METHOD_NOT_ALLOWED', requestId);
}
