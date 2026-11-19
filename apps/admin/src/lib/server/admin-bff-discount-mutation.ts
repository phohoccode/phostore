import type { NextResponse } from 'next/server';
import type { AdminBffMutationContext } from './admin-bff-context';
import { readAdminJson } from './admin-bff-json';
import { uuidPattern } from './admin-bff-validation';

export async function dispatchDiscountMutation(
  ctx: AdminBffMutationContext,
): Promise<NextResponse | null> {
  const { request, path, requestId, client, errorResponse, successResponse } = ctx;
  const method = request.method;
  if (method === 'PATCH' && path[0] === 'discount-codes' && path.length === 2) {
    if (!uuidPattern.test(path[1]!)) return errorResponse(400, 'INVALID_ID', requestId);
    if (!(request.headers.get('content-type') || '').includes('application/json'))
      return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
    const body = await readAdminJson(request);
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return errorResponse(400, 'INVALID_DISCOUNT_REQUEST', requestId);
    return successResponse(await client.patchDiscountCode(path[1]!, body), requestId);
  }
  if (method === 'POST' || method === 'PUT') {
    if (
      path[0] === 'discount-codes' &&
      ((request.method === 'POST' && path.length === 1) ||
        (request.method === 'PUT' && path.length === 2))
    ) {
      if (path.length > 1 && !uuidPattern.test(path[1]!))
        return errorResponse(400, 'INVALID_ID', requestId);
      if (!(request.headers.get('content-type') || '').includes('application/json'))
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body = await readAdminJson(request);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        return errorResponse(400, 'INVALID_BODY', requestId);
      return successResponse(
        path.length === 1
          ? await client.createDiscountCode(body)
          : await client.updateDiscountCode(path[1]!, body),
        requestId,
      );
    }
  }
  return null;
}
