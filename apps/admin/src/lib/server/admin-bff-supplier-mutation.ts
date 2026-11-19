import type { NextResponse } from 'next/server';
import {
  isSupplierId,
  isEmptySupplierRequest,
  parseSupplierSalesAction,
  isVuaviaSalesApproval,
} from '@sumistore/contracts';
import type { AdminBffMutationContext } from './admin-bff-context';
import { bodyTooLarge } from './admin-bff-policy';
import { readAdminJson } from './admin-bff-json';
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Session, Origin and CSRF have already been checked by the main BFF wrapper. */
export async function dispatchSupplierPost(
  input: AdminBffMutationContext,
): Promise<NextResponse | null> {
  const {
    request,
    path,
    key,
    requestId,
    client,
    session,
    errorResponse,
    successResponse,
    invalidatePublicCatalogCache,
  } = input;
  if (path[0] === 'suppliers' && path[1] === 'vuavia') {
    if (request.method !== 'POST' || request.nextUrl.searchParams.size)
      return errorResponse(400, 'INVALID_INPUT', requestId);
    if (bodyTooLarge(request)) return errorResponse(413, 'BODY_TOO_LARGE', requestId);
    if (key === 'suppliers/vuavia/refresh') {
      const body = await readAdminJson(request);
      if (
        !body ||
        Object.keys(body).some((name) => name !== 'endpoint') ||
        !['products', 'balance', 'orders'].includes(body.endpoint)
      )
        return errorResponse(400, 'INVALID_INPUT', requestId);
      return successResponse(await client.refreshVuavia(body.endpoint), requestId);
    }
    if (path.length === 5 && path[2] === 'reconciliation' && path[4] === 'reference') {
      if (session.role !== 'OWNER') return errorResponse(403, 'OWNER_REQUIRED', requestId);
      if (!uuidPattern.test(path[3]!)) return errorResponse(400, 'INVALID_ID', requestId);
      return successResponse(
        await client.bindVuaviaReference(path[3]!, await readAdminJson(request)),
        requestId,
      );
    }
    return errorResponse(404, 'ROUTE_NOT_FOUND', requestId);
  }

  if (path[0] === 'catalog' && path[1] === 'suppliers' && path.length === 4 && path[3] === 'sync') {
    // Shape check only; the API enforces registry membership fail-closed.
    if (!isSupplierId(path[2])) return errorResponse(400, 'INVALID_SUPPLIER_ID', requestId);
    if (!(request.headers.get('content-type') || '').includes('application/json'))
      return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
    const body = await readAdminJson(request);
    if (!isEmptySupplierRequest(body) || request.nextUrl.searchParams.size)
      return errorResponse(400, 'INVALID_BODY', requestId);
    const result = await client.syncCatalogSupplier(path[2]);
    invalidatePublicCatalogCache();
    return successResponse(result, requestId);
  }
  if (
    path[0] === 'catalog' &&
    path[1] === 'suppliers' &&
    isSupplierId(path[2]) &&
    path.length === 4 &&
    path[3] === 'sales'
  ) {
    if (!(request.headers.get('content-type') || '').includes('application/json'))
      return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
    if (bodyTooLarge(request)) return errorResponse(413, 'BODY_TOO_LARGE', requestId);
    const body = await readAdminJson(request);
    const parsed = parseSupplierSalesAction(body);
    if (!parsed || request.nextUrl.searchParams.size)
      return errorResponse(400, 'INVALID_SALES_ACTION', requestId);
    const { action, approval } = parsed;
    // Provider approval remains opaque for future sources; backend enforces each capability.
    if (approval && session.role !== 'OWNER')
      return errorResponse(403, 'OWNER_REQUIRED', requestId);
    if (path[2] === 'vuavia') {
      if (action === 'enable' && session.role !== 'OWNER')
        return errorResponse(403, 'OWNER_REQUIRED', requestId);
      if (approval && !isVuaviaSalesApproval(approval))
        return errorResponse(400, 'VUAVIA_INVALID_APPROVAL', requestId);
    }
    const result = await client.setSupplierSalesEnabled(path[2], action === 'enable', approval);
    invalidatePublicCatalogCache();
    return successResponse(result, requestId);
  }
  // POST /catalog/sync-runs
  if (key === 'supplier/wallet/refresh') {
    await readAdminJson(request);
    return successResponse(await client.refreshWallet(), requestId);
  }
  if (key === 'suppliers/canboso/refresh') {
    const contentType = request.headers.get('content-type') || '';
    if (!contentType.includes('application/json'))
      return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
    const body = await readAdminJson(request);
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
  return null;
}
