import type { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { revalidatePath, revalidateTag } from 'next/cache';
import { dispatchAdminAuth } from './admin-bff-auth';
import { errorResponse, successResponse, gatewayError } from './admin-bff-response';
import { getAdminSessionManager, extractCookieHeader } from './session';
import { getAuthenticatedServerClient } from './client';
import { dispatchAdminReadRoute } from './admin-bff-read-handler';
import {
  dispatchCatalogSupplierPost,
  dispatchCatalogPatch,
  dispatchWebsiteImage,
  isWebsiteImagePath,
} from './admin-bff-catalog-mutation';
import { dispatchDiscountMutation } from './admin-bff-discount-mutation';
import { dispatchAnnouncementMutation } from './admin-bff-announcement-mutation';
import { dispatchBotMutation } from './admin-bff-bot-mutation';
import { dispatchOrderMutation } from './admin-bff-order-mutation';
import { dispatchSettingsMutation } from './admin-bff-settings-mutation';
import { dispatchCustomerWalletMutation } from './admin-bff-customer-wallet-mutation';
import {
  bodyTooLarge,
  ADMIN_BFF_IMAGE_MAX_BODY_BYTES,
  getExpectedOrigin,
  hasBrowserAuthorization,
  invalidAdminPath,
  routeKey,
  validateExactOrigin,
} from './admin-bff-policy';

function invalidatePublicCatalogCache() {
  revalidateTag('public-catalog');
  revalidatePath('/');
  revalidatePath('/products');
  revalidatePath('/products/[slug]', 'page');
}

/** One browser boundary for every Admin domain. Domain handlers receive protected context. */
export async function handleAdminRequest(request: NextRequest, path: string[]) {
  const requestId = randomUUID();
  if (hasBrowserAuthorization(request))
    return errorResponse(400, 'BROWSER_AUTHORIZATION_PROHIBITED', requestId);
  if (invalidAdminPath(path)) return errorResponse(400, 'INVALID_PATH_TRAVERSAL', requestId);
  const method = request.method;
  const image = (method === 'PUT' || method === 'DELETE') && isWebsiteImagePath(path);
  if (method !== 'GET' && bodyTooLarge(request, image ? ADMIN_BFF_IMAGE_MAX_BODY_BYTES : undefined))
    return errorResponse(413, image ? 'PRODUCT_IMAGE_TOO_LARGE' : 'BODY_TOO_LARGE', requestId);
  try {
    const key = routeKey(path);
    const auth = await dispatchAdminAuth(request, key, requestId);
    if (auth) return auth;
    if (method !== 'GET') {
      if (image && !validateExactOrigin(request))
        return errorResponse(403, 'ORIGIN_INVALID', requestId);
      await getAdminSessionManager().protectMutation({
        cookieHeader: extractCookieHeader(request),
        csrfToken: request.headers.get('x-csrf-token'),
        origin: request.headers.get('origin'),
        expectedOrigin: getExpectedOrigin(request),
        method,
      });
    }
    const { client, session } = await getAuthenticatedServerClient(request, requestId);
    const ctx = {
      request,
      path,
      key,
      requestId,
      client,
      session,
      errorResponse,
      successResponse,
      invalidatePublicCatalogCache,
    };
    if (method === 'GET') return await dispatchAdminReadRoute(ctx);
    if (image) return (await dispatchWebsiteImage(ctx))!;
    if (method === 'POST') {
      const supplierCatalog = await dispatchCatalogSupplierPost(ctx);
      if (supplierCatalog) return supplierCatalog;
    }
    if (method === 'PATCH') {
      const catalog = await dispatchCatalogPatch(ctx);
      if (catalog) return catalog;
    }
    for (const dispatch of [
      dispatchDiscountMutation,
      dispatchAnnouncementMutation,
      dispatchBotMutation,
      dispatchOrderMutation,
      dispatchSettingsMutation,
      dispatchCustomerWalletMutation,
    ]) {
      const response = await dispatch(ctx);
      if (response) return response;
    }
    return errorResponse(404, 'ADMIN_ROUTE_NOT_FOUND', requestId);
  } catch (err: unknown) {
    return gatewayError(err, requestId);
  }
}
