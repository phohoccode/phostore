import { NextRequest, type NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import {
  AdminServerApiError,
  AdminServerAuthError,
  AdminSessionSecurityError,
} from '@sumistore/admin-server';
import type { CatalogSyncInput, CatalogProductPatch } from '@/lib/admin-data-provider';
import type { AdminBffMutationContext, ErrorResponse, SuccessResponse } from './admin-bff-context';
import { dispatchSupplierPost } from './admin-bff-supplier-mutation';
import { getAdminSessionManager, extractCookieHeader } from './session';
import { getAuthenticatedServerClient } from './client';
import {
  bodyTooLarge,
  ADMIN_BFF_IMAGE_MAX_BODY_BYTES,
  readBoundedAdminImage,
  getExpectedOrigin,
  hasBrowserAuthorization,
  invalidAdminPath,
  validateExactOrigin,
} from './admin-bff-policy';
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type MutationResponses = {
  errorResponse: ErrorResponse;
  successResponse: SuccessResponse;
  invalidatePublicCatalogCache: () => void;
};
/** Called only after the main BFF has authenticated and protected the mutation. */
export async function dispatchCatalogSupplierPost(
  input: AdminBffMutationContext,
): Promise<NextResponse | null> {
  const {
    request,
    key,
    requestId,
    client,
    errorResponse,
    successResponse,
    invalidatePublicCatalogCache,
  } = input;
  const supplier = await dispatchSupplierPost(input);
  if (supplier) return supplier;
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
  return null;
}

export async function catalogProductPatch(
  request: NextRequest,
  path: string[],
  requestId: string,
  responses: MutationResponses,
): Promise<NextResponse> {
  const { errorResponse, successResponse, invalidatePublicCatalogCache } = responses;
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

      const { client } = await getAuthenticatedServerClient(request, requestId);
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

export async function websiteImageMutation(
  request: NextRequest,
  params: { path: string[] },
  method: 'PUT' | 'DELETE',
  responses: MutationResponses,
) {
  const { errorResponse, successResponse, invalidatePublicCatalogCache } = responses;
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
