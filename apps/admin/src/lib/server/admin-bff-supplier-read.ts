import type { NextResponse } from 'next/server';
import { supplierAdminReadPath, type SupplierAdminReadEndpoint } from '@sumistore/contracts';
import type { AdminBffContext } from './admin-bff-context';

/** Supplier membership and read capability remain authoritative in the API. No vendor fallback. */
export async function dispatchSupplierRead(input: AdminBffContext): Promise<NextResponse | null> {
  const { request, path, requestId, client, errorResponse, successResponse } = input;
  if (path[0] !== 'suppliers') return null;
  if (path.length !== 3 && !(path.length === 4 && path[2] === 'orders'))
    return errorResponse(404, 'ADMIN_ROUTE_NOT_FOUND', requestId);
  const query = request.nextUrl.searchParams;
  const result = supplierAdminReadPath(path[1], path[2], query, path[3]);
  if ('error' in result) return errorResponse(result.status, result.error, requestId);
  return successResponse(
    await client.getSupplierRead(
      path[1],
      path[2] as SupplierAdminReadEndpoint,
      Object.fromEntries(query),
      path[3] === undefined ? undefined : Number(path[3]),
    ),
    requestId,
  );
}
