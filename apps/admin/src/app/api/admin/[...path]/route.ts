import { NextRequest, NextResponse } from 'next/server';
import '@/lib/server/workspace-env';
import { randomUUID } from 'node:crypto';
import { revalidatePath, revalidateTag } from 'next/cache';
import {
  AdminServerApiError,
  AdminServerAuthError,
  AdminSessionSecurityError,
} from '@sumistore/admin-server';
import type { CatalogSyncInput, CatalogProductPatch } from '@/lib/admin-data-provider';
import {
  type AdminSettingsPatch,
  type RefundAdminActionInput,
  isSupplierId,
  type CatalogSupplierId,
} from '@sumistore/contracts';
import {
  authenticateAndEstablishSession,
  getAdminSessionManager,
  revokeSession,
  extractCookieHeader,
  getSession,
  getSessionCsrfToken,
} from '@/lib/server/session';
import { getAuthenticatedServerClient } from '@/lib/server/client';
import { dispatchAdminReadRoute } from '@/lib/server/admin-bff-read-handler';
import {
  bodyTooLarge,
  ADMIN_BFF_IMAGE_MAX_BODY_BYTES,
  readBoundedAdminImage,
  getExpectedOrigin,
  hasBrowserAuthorization,
  invalidAdminPath,
  routeKey,
  validateExactOrigin,
} from '@/lib/server/admin-bff-policy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function invalidatePublicCatalogCache() {
  revalidateTag('public-catalog');
  revalidatePath('/');
  revalidatePath('/products');
  revalidatePath('/products/[slug]', 'page');
}
function errorResponse(
  status: number,
  code: string,
  requestId: string,
  extra?: { reasonCodes?: string[]; retryAfterSeconds?: number },
): NextResponse {
  console.log('[BFF errorResponse]', status, code);
  const headers = new Headers();
  headers.set('cache-control', 'no-store');
  headers.set('content-type', 'application/json');
  headers.set('x-request-id', requestId);
  if (extra?.retryAfterSeconds && extra.retryAfterSeconds > 0)
    headers.set('retry-after', String(Math.ceil(extra.retryAfterSeconds)));

  return NextResponse.json(
    {
      error: {
        code,
        ...(extra?.reasonCodes?.length ? { reasonCodes: extra.reasonCodes } : {}),
        ...(extra?.retryAfterSeconds && extra.retryAfterSeconds > 0
          ? { retryAfterSeconds: Math.ceil(extra.retryAfterSeconds) }
          : {}),
      },
      requestId,
    },
    { status, headers },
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
    { status: 200, headers },
  );
}

export async function GET(request: NextRequest, { params }: { params: { path: string[] } }) {
  const requestId = randomUUID();
  const path = params.path;

  // 1. Chặn browser-supplied Authorization header
  if (hasBrowserAuthorization(request)) {
    return errorResponse(400, 'BROWSER_AUTHORIZATION_PROHIBITED', requestId);
  }

  // 2. Chặn path traversal & ký tự bất thường
  if (invalidAdminPath(path)) {
    return errorResponse(400, 'INVALID_PATH_TRAVERSAL', requestId);
  }

  const key = routeKey(path);

  // 3. Auth session route (cho phép kiểm tra trạng thái session và nạp CSRF token)
  if (key === 'auth/session') {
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
        requestId,
      );
    } catch {
      return errorResponse(503, 'AUTH_DATABASE_UNAVAILABLE', requestId);
    }
  }

  // 4. Các route dữ liệu yêu cầu xác thực phiên server
  try {
    const { client } = await getAuthenticatedServerClient(request, requestId);

    return await dispatchAdminReadRoute({
      request,
      path,
      key,
      requestId,
      client,
      errorResponse,
      successResponse,
    });
  } catch (err: unknown) {
    if (
      err instanceof AdminServerAuthError ||
      (err instanceof AdminSessionSecurityError && err.code.startsWith('SESSION_'))
    ) {
      return errorResponse(401, 'ADMIN_AUTH_REQUIRED', requestId);
    }
    if (err instanceof AdminSessionSecurityError) {
      return errorResponse(403, err.code, requestId);
    }
    if (err instanceof AdminServerApiError) {
      return errorResponse(err.statusCode, err.code, requestId, {
        retryAfterSeconds: err.retryAfterSeconds,
      });
    }
    return errorResponse(503, 'ADMIN_GATEWAY_ERROR', requestId);
  }
}

export async function POST(request: NextRequest, { params }: { params: { path: string[] } }) {
  const requestId = randomUUID();
  const path = params.path;
  const key = routeKey(path);

  // 1. Chặn browser Authorization header
  if (hasBrowserAuthorization(request)) {
    return errorResponse(400, 'BROWSER_AUTHORIZATION_PROHIBITED', requestId);
  }

  // 2. Chặn traversal
  if (invalidAdminPath(path)) {
    return errorResponse(400, 'INVALID_PATH_TRAVERSAL', requestId);
  }

  // 3. Body size validation
  if (bodyTooLarge(request)) {
    return errorResponse(413, 'BODY_TOO_LARGE', requestId);
  }

  // --- AUTH LOGIN ---
  if (key === 'auth/login') {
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

      const { email, password, rememberMe } = body as {
        email?: unknown;
        password?: unknown;
        rememberMe?: unknown;
      };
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
        responseHeaders,
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'AUTH_FAILED';
      const status =
        msg === 'INVALID_CREDENTIALS'
          ? 401
          : msg === 'ADMIN_ACCESS_DENIED'
            ? 403
            : msg === 'AUTH_PROVIDER_UNCONFIGURED' ||
                msg === 'AUTH_PROVIDER_UNAVAILABLE' ||
                msg === 'AUTH_PROVIDER_MALFORMED_RESPONSE' ||
                msg === 'AUTH_DATABASE_UNAVAILABLE' ||
                msg === 'BACKEND_MEMBERSHIP_CHECK_FAILED'
              ? 503
              : 400;
      return errorResponse(status, msg, requestId);
    }
  }

  // --- AUTH LOGOUT ---
  if (key === 'auth/logout') {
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
      method: request.method,
    });

    const { client, session } = await getAuthenticatedServerClient(request, requestId);

    if (path[0] === 'suppliers' && path[1] === 'vuavia') {
      if (request.method !== 'POST' || request.nextUrl.searchParams.size)
        return errorResponse(400, 'INVALID_INPUT', requestId);
      if (bodyTooLarge(request)) return errorResponse(413, 'BODY_TOO_LARGE', requestId);
      if (key === 'suppliers/vuavia/refresh') {
        const body = await request.json();
        if (!body || Object.keys(body).some(name => name !== 'endpoint') || !['products', 'balance', 'orders'].includes(body.endpoint))
          return errorResponse(400, 'INVALID_INPUT', requestId);
        return successResponse(await client.refreshVuavia(body.endpoint), requestId);
      }
      if (path.length === 5 && path[2] === 'reconciliation' && path[4] === 'reference') {
        if (session.role !== 'OWNER') return errorResponse(403, 'OWNER_REQUIRED', requestId);
        if (!uuidPattern.test(path[3]!)) return errorResponse(400, 'INVALID_ID', requestId);
        return successResponse(await client.bindVuaviaReference(path[3]!, await request.json()), requestId);
      }
      return errorResponse(404, 'ROUTE_NOT_FOUND', requestId);
    }

    if (
      path[0] === 'discount-codes' &&
      ((request.method === 'POST' && path.length === 1) ||
        (request.method === 'PUT' && path.length === 2))
    ) {
      if (path.length > 1 && !uuidPattern.test(path[1]!))
        return errorResponse(400, 'INVALID_ID', requestId);
      if (!(request.headers.get('content-type') || '').includes('application/json'))
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const text = await request.text();
      if (Buffer.byteLength(text) > 65536) return errorResponse(413, 'BODY_TOO_LARGE', requestId);
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        return errorResponse(400, 'INVALID_BODY', requestId);
      }
      if (!body || typeof body !== 'object' || Array.isArray(body))
        return errorResponse(400, 'INVALID_BODY', requestId);
      return successResponse(
        path.length === 1
          ? await client.createDiscountCode(body)
          : await client.updateDiscountCode(path[1]!, body),
        requestId,
      );
    }
    if (path[0] === 'announcements' && path.length === 1) {
      if (!(request.headers.get('content-type') || '').includes('application/json'))
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        return errorResponse(400, 'INVALID_BODY', requestId);
      return successResponse(await client.createAnnouncement(body as any), requestId);
    }
    if (
      path[0] === 'announcements' &&
      path.length === 3 &&
      ['publish', 'archive'].includes(path[2]!)
    ) {
      if (!uuidPattern.test(path[1]!))
        return errorResponse(400, 'INVALID_ANNOUNCEMENT_ID', requestId);
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length)
        return errorResponse(400, 'INVALID_BODY', requestId);
      return successResponse(
        path[2] === 'publish'
          ? await client.publishAnnouncement(path[1]!)
          : await client.archiveAnnouncement(path[1]!),
        requestId,
      );
    }

    if (
      path[0] === 'catalog' &&
      path[1] === 'suppliers' &&
      path.length === 4 &&
      path[3] === 'sync'
    ) {
      // Shape check only; the API enforces registry membership fail-closed.
      if (!isSupplierId(path[2])) return errorResponse(400, 'INVALID_SUPPLIER_ID', requestId);
      if (!(request.headers.get('content-type') || '').includes('application/json'))
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body = await request.json().catch(() => null);
      if (
        !body ||
        typeof body !== 'object' ||
        Array.isArray(body) ||
        Object.keys(body).length ||
        request.nextUrl.searchParams.size
      )
        return errorResponse(400, 'INVALID_BODY', requestId);
      const result = await client.syncCatalogSupplier(path[2] as CatalogSupplierId);
      invalidatePublicCatalogCache();
      return successResponse(result, requestId);
    }
    if (
      path[0] === 'catalog' &&
      path[1] === 'suppliers' &&
      (path[2] === 'canboso' || path[2] === 'sumistore' || path[2] === 'vuavia') &&
      path.length === 4 &&
      path[3] === 'sales'
    ) {
      if (!(request.headers.get('content-type') || '').includes('application/json'))
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      if (bodyTooLarge(request)) return errorResponse(413, 'BODY_TOO_LARGE', requestId);
      const body = await request.json().catch(() => null);
      if (
        !body ||
        typeof body !== 'object' ||
        Array.isArray(body) ||
        !('action' in body) ||
        !['enable', 'disable'].includes((body as { action?: unknown }).action as string) ||
        request.nextUrl.searchParams.size
      )
        return errorResponse(400, 'INVALID_SALES_ACTION', requestId);
      const action = (body as {action:'enable'|'disable'}).action;
      let approval: import('@sumistore/contracts').VuaviaSalesApproval | undefined;
      if (path[2] === 'vuavia') {
        if (action === 'enable' && session.role !== 'OWNER') return errorResponse(403,'OWNER_REQUIRED',requestId);
        if (Object.keys(body).some(key => !['action','approval'].includes(key))) return errorResponse(400,'INVALID_SALES_ACTION',requestId);
        if ('approval' in body) {
          const candidate = body.approval;
          if (action !== 'enable' || !candidate || typeof candidate !== 'object' || Array.isArray(candidate) ||
            Object.keys(candidate).some(key => !['currency','confirmedNonIdempotentPurchase','verificationReference'].includes(key)) ||
            candidate.currency !== 'VND' || candidate.confirmedNonIdempotentPurchase !== true ||
            typeof candidate.verificationReference !== 'string' || candidate.verificationReference.trim().length<10 || candidate.verificationReference.trim().length>500)
            return errorResponse(400,'VUAVIA_INVALID_APPROVAL',requestId);
          approval = candidate;
        }
      }
      const result = await client.setSupplierSalesEnabled(
        path[2],
        action === 'enable',
        approval,
      );
      invalidatePublicCatalogCache();
      return successResponse(result, requestId);
    }
    // POST /catalog/sync-runs
    if (key === 'supplier/wallet/refresh') {
      return successResponse(await client.refreshWallet(), requestId);
    }
    if (key === 'suppliers/canboso/refresh') {
      const contentType = request.headers.get('content-type') || '';
      if (!contentType.includes('application/json'))
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object' || !('endpoint' in body)) {
        return errorResponse(400, 'INVALID_BODY', requestId);
      }
      const endpoint = (body as { endpoint: string }).endpoint;
      if (!['products', 'balance', 'orders'].includes(endpoint)) {
        return errorResponse(400, 'INVALID_ENDPOINT', requestId);
      }
      const data = await client.refreshCanboso(endpoint as 'products' | 'balance' | 'orders');
      return successResponse(data, requestId);
    }
    if (['bot-content/reset', 'bot-content/preview', 'bot-commands/sync'].includes(key)) {
      if (!(request.headers.get('content-type') || '').includes('application/json'))
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body = await request.json().catch(() => null);
      const data =
        key === 'bot-content/reset'
          ? await client.resetBotContent(body)
          : key === 'bot-content/preview'
            ? await client.previewBotContent(body)
            : await client.syncBotCommands(body);
      return successResponse(data, requestId);
    }
    if (key === 'catalog/sync-runs') {
      const contentType = request.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      }

      const body = (await request.json().catch(() => ({}))) as CatalogSyncInput;
      if (!body || typeof body !== 'object' || !('kind' in body)) {
        return errorResponse(400, 'INVALID_SYNC_INPUT', requestId);
      }
      const data = await client.startCatalogSync(body);
      // The sync runs asynchronously, but invalidating now prevents an old
      // Next data snapshot from surviving the admin action. Public reads are
      // no-store as a second line of defence while the run is in progress.
      invalidatePublicCatalogCache();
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
      if (!contentType.includes('application/json'))
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body: unknown = await request.json().catch(() => null);
      if (
        typeof body !== 'object' ||
        body === null ||
        Array.isArray(body) ||
        Object.keys(body).length > 0
      ) {
        return errorResponse(400, 'INVALID_BODY', requestId);
      }

      const data =
        action === 'manual-review'
          ? await client.manualReviewFulfillment(id)
          : await client.retryFulfillmentDelivery(id);
      if (
        !data ||
        (action === 'manual-review'
          ? !('review' in data) || data.review !== true
          : !('queued' in data) || data.queued !== true)
      )
        return errorResponse(502, 'MALFORMED_RESPONSE', requestId);
      return successResponse(data, requestId);
    }
    if (path.length === 3 && path[0] === 'order-resolutions') {
      if (
        !uuidPattern.test(path[1]) ||
        ![
          'REVIEW',
          'RECONCILE',
          'PENDING_CONFIRMATION',
          'REFUNDED',
          'REJECTED',
          'RECORD_MANUAL_REFUND',
        ].includes(path[2])
      )
        return errorResponse(400, 'INVALID_RESOLUTION_ACTION', requestId);
      const contentType = request.headers.get('content-type') || '';
      if (!contentType.includes('application/json'))
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        return errorResponse(400, 'INVALID_BODY', requestId);
      const keys = Object.keys(body as Record<string, unknown>);
      if (
        keys.some(
          (key) =>
            ![
              'revision',
              'reference',
              'hash',
              'reason',
              'amountVnd',
              'method',
              'transferredAt',
              'confirmedTransferred',
            ].includes(key),
        )
      )
        return errorResponse(400, 'INVALID_BODY', requestId);
      return successResponse(
        await client.updateOrderResolution(
          path[1],
          path[2],
          body as RefundAdminActionInput & { revision: number },
        ),
        requestId,
      );
    }

    return errorResponse(404, 'ADMIN_ROUTE_NOT_FOUND', requestId);
  } catch (err: unknown) {
    if (
      err instanceof AdminServerAuthError ||
      (err instanceof AdminSessionSecurityError && err.code.startsWith('SESSION_'))
    ) {
      return errorResponse(401, 'ADMIN_AUTH_REQUIRED', requestId);
    }
    if (err instanceof AdminSessionSecurityError) {
      return errorResponse(403, err.code, requestId);
    }
    if (err instanceof AdminServerApiError) {
      return errorResponse(err.statusCode, err.code, requestId, {
        retryAfterSeconds: err.retryAfterSeconds,
      });
    }
    return errorResponse(503, 'ADMIN_GATEWAY_ERROR', requestId);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: { path: string[] } }) {
  const requestId = randomUUID();
  const path = params.path;

  // 1. Chặn browser Authorization header
  if (hasBrowserAuthorization(request)) {
    return errorResponse(400, 'BROWSER_AUTHORIZATION_PROHIBITED', requestId);
  }

  // 2. Chặn traversal
  if (invalidAdminPath(path)) {
    return errorResponse(400, 'INVALID_PATH_TRAVERSAL', requestId);
  }

  // 3. Body size validation
  if (bodyTooLarge(request)) {
    return errorResponse(413, 'BODY_TOO_LARGE', requestId);
  }

  if (path.length === 1 && path[0] === 'bot-content') {
    try {
      await getAdminSessionManager().protectMutation({
        cookieHeader: extractCookieHeader(request),
        csrfToken: request.headers.get('x-csrf-token'),
        origin: request.headers.get('origin'),
        expectedOrigin: getExpectedOrigin(request),
        method: 'PATCH',
      });
      if (!(request.headers.get('content-type') || '').includes('application/json'))
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body = await request.json().catch(() => null);
      const { client, session } = await getAuthenticatedServerClient(request, requestId);
      return successResponse(await client.updateBotContent(body), requestId);
    } catch (err) {
      if (
        err instanceof AdminServerAuthError ||
        (err instanceof AdminSessionSecurityError && err.code.startsWith('SESSION_'))
      )
        return errorResponse(401, 'ADMIN_AUTH_REQUIRED', requestId);
      if (err instanceof AdminSessionSecurityError) return errorResponse(403, err.code, requestId);
      if (err instanceof AdminServerApiError)
        return errorResponse(err.statusCode, err.code, requestId, {
          retryAfterSeconds: err.retryAfterSeconds,
        });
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
    if (!contentType.includes('application/json'))
      return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
    const body = (await request.json().catch(() => ({}))) as AdminSettingsPatch;
    if (
      !body ||
      typeof body.salesMaintenance !== 'boolean' ||
      (body.catalogSyncIntervalSeconds !== undefined &&
        (!Number.isInteger(body.catalogSyncIntervalSeconds) ||
          ![0, 300, 600, 900, 1800, 3600].includes(body.catalogSyncIntervalSeconds)))
    )
      return errorResponse(400, 'INVALID_SETTINGS_PATCH', requestId);
    const { client, session } = await getAuthenticatedServerClient(request, requestId);
    const data = await client.updateSettings(body);
    return successResponse(data, requestId);
  }

  if (path[0] === 'discount-codes' && path.length === 2) {
    if (!uuidPattern.test(path[1]!)) return errorResponse(400, 'INVALID_ID', requestId);
    try {
      await getAdminSessionManager().protectMutation({
        cookieHeader: extractCookieHeader(request),
        csrfToken: request.headers.get('x-csrf-token'),
        origin: request.headers.get('origin'),
        expectedOrigin: getExpectedOrigin(request),
        method: 'PATCH',
      });
      if (!(request.headers.get('content-type') || '').includes('application/json'))
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const text = await request.text();
      if (Buffer.byteLength(text) > 65536) return errorResponse(413, 'BODY_TOO_LARGE', requestId);
      const { client } = await getAuthenticatedServerClient(request, requestId);
      return successResponse(await client.patchDiscountCode(path[1]!, JSON.parse(text)), requestId);
    } catch (err) {
      if (err instanceof AdminServerApiError)
        return errorResponse(err.statusCode, err.code, requestId);
      if (err instanceof AdminSessionSecurityError) return errorResponse(403, err.code, requestId);
      return errorResponse(400, 'INVALID_DISCOUNT_REQUEST', requestId);
    }
  }
  if (path[0] === 'announcements' && path.length === 2) {
    const id = path[1];
    if (!uuidPattern.test(id!)) return errorResponse(400, 'INVALID_ANNOUNCEMENT_ID', requestId);
    const manager = getAdminSessionManager();
    await manager.protectMutation({
      cookieHeader: extractCookieHeader(request),
      csrfToken: request.headers.get('x-csrf-token'),
      origin: request.headers.get('origin'),
      expectedOrigin: getExpectedOrigin(request),
      method: 'PATCH',
    });
    if (!(request.headers.get('content-type') || '').includes('application/json'))
      return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return errorResponse(400, 'INVALID_BODY', requestId);
    const { client } = await getAuthenticatedServerClient(request, requestId);
    try {
      return successResponse(await client.updateAnnouncement(id!, body as any), requestId);
    } catch (err) {
      if (err instanceof AdminServerApiError)
        return errorResponse(err.statusCode, err.code, requestId);
      throw err;
    }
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
      invalidatePublicCatalogCache();
      return successResponse(data, requestId);
    } catch (err: unknown) {
      if (
        err instanceof AdminServerAuthError ||
        (err instanceof AdminSessionSecurityError && err.code.startsWith('SESSION_'))
      ) {
        return errorResponse(401, 'ADMIN_AUTH_REQUIRED', requestId);
      }
      if (err instanceof AdminSessionSecurityError) {
        return errorResponse(403, err.code, requestId);
      }
      if (err instanceof AdminServerApiError) {
        return errorResponse(err.statusCode, err.code, requestId, {
          reasonCodes: err.code === 'PUBLISH_VALIDATION_FAILED' ? err.reasonCodes : undefined,
          retryAfterSeconds: err.retryAfterSeconds,
        });
      }
      return errorResponse(503, 'ADMIN_GATEWAY_ERROR', requestId);
    }
  }

  return errorResponse(404, 'ADMIN_ROUTE_NOT_FOUND', requestId);
}

async function websiteImageMutation(
  request: NextRequest,
  params: { path: string[] },
  method: 'PUT' | 'DELETE',
) {
  const requestId = randomUUID();
  const path = params.path;
  if (hasBrowserAuthorization(request))
    return errorResponse(400, 'BROWSER_AUTHORIZATION_PROHIBITED', requestId);
  if (invalidAdminPath(path)) return errorResponse(400, 'INVALID_PATH_TRAVERSAL', requestId);
  if (
    path.length !== 4 ||
    path[0] !== 'catalog' ||
    path[1] !== 'products' ||
    path[3] !== 'website-image' ||
    !uuidPattern.test(path[2]!)
  )
    return errorResponse(404, 'ADMIN_ROUTE_NOT_FOUND', requestId);
  if (bodyTooLarge(request, ADMIN_BFF_IMAGE_MAX_BODY_BYTES))
    return errorResponse(413, 'PRODUCT_IMAGE_TOO_LARGE', requestId);
  if (!validateExactOrigin(request)) return errorResponse(403, 'ORIGIN_INVALID', requestId);
  try {
    const manager = getAdminSessionManager();
    await manager.protectMutation({
      cookieHeader: extractCookieHeader(request),
      csrfToken: request.headers.get('x-csrf-token'),
      origin: request.headers.get('origin'),
      expectedOrigin: getExpectedOrigin(request),
      method,
    });
    const { client } = await getAuthenticatedServerClient(request, requestId);
    const version = request.headers.get('if-match');
    if (
      !version ||
      !/^"[1-9][0-9]{0,9}"$/.test(version) ||
      Number(version.slice(1, -1)) > 2147483646
    )
      return errorResponse(400, 'PRODUCT_IMAGE_VERSION_REQUIRED', requestId);
    let data;
    if (method === 'PUT') {
      const contentType = request.headers.get('content-type') || '';
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(contentType))
        return errorResponse(415, 'PRODUCT_IMAGE_INVALID_TYPE', requestId);
      const bytes = await readBoundedAdminImage(request);
      if (!bytes.length) return errorResponse(400, 'PRODUCT_IMAGE_INVALID', requestId);
      data = await client.uploadCatalogProductImage(
        path[2]!,
        Number(version.slice(1, -1)),
        bytes,
        contentType,
      );
    } else {
      const body = await readBoundedAdminImage(request, 0);
      if (body.length) return errorResponse(400, 'PRODUCT_IMAGE_BODY_PROHIBITED', requestId);
      data = await client.removeCatalogProductImage(path[2]!, Number(version.slice(1, -1)));
    }
    invalidatePublicCatalogCache();
    return successResponse(data, requestId);
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'PRODUCT_IMAGE_TOO_LARGE')
      return errorResponse(
        method === 'PUT' ? 413 : 400,
        method === 'PUT' ? 'PRODUCT_IMAGE_TOO_LARGE' : 'PRODUCT_IMAGE_BODY_PROHIBITED',
        requestId,
      );
    if (
      err instanceof AdminServerAuthError ||
      (err instanceof AdminSessionSecurityError && err.code.startsWith('SESSION_'))
    )
      return errorResponse(401, 'ADMIN_AUTH_REQUIRED', requestId);
    if (err instanceof AdminSessionSecurityError) return errorResponse(403, err.code, requestId);
    if (err instanceof AdminServerApiError)
      return errorResponse(err.statusCode, err.code, requestId, {
        retryAfterSeconds: err.retryAfterSeconds,
      });
    return errorResponse(503, 'ADMIN_GATEWAY_ERROR', requestId);
  }
}

export function PUT(request: NextRequest, context: { params: { path: string[] } }) {
  if (context.params.path[0] === 'discount-codes' && context.params.path.length === 2)
    return POST(request, context);
  return websiteImageMutation(request, context.params, 'PUT');
}

export function DELETE(request: NextRequest, context: { params: { path: string[] } }) {
  return websiteImageMutation(request, context.params, 'DELETE');
}
