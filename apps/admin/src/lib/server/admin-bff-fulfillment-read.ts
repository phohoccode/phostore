import type { FulfillmentStatus, SalesChannel } from '@sumistore/contracts';
import type { NextResponse } from 'next/server';
import type { AdminBffContext } from './admin-bff-context';
import { hasOnlyQueryKeys, uuidPattern } from './admin-bff-read-query';

export async function dispatchFulfillmentRead(
  input: AdminBffContext,
): Promise<NextResponse | null> {
  const { request, path, key, requestId, client, errorResponse, successResponse } = input;
  if (path[0] !== 'fulfillment') return null;
  const searchParams = request.nextUrl.searchParams;
  const queryKeys: Record<string, readonly string[]> = {
    fulfillment: ['page', 'limit', 'status', 'search', 'channel'],
    'fulfillment/reconciliation': ['page', 'limit', 'search', 'channel'],
  };
  if (!hasOnlyQueryKeys(searchParams, queryKeys[key] ?? []))
    return errorResponse(400, 'INVALID_QUERY', requestId);
  // --- FULFILLMENT ROUTES ---
  if (key === 'fulfillment') {
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const status = searchParams.get('status') as FulfillmentStatus | undefined;
    const search = searchParams.get('search') || undefined;
    const channel = searchParams.get('channel') as SalesChannel | undefined;

    const data = await client.listFulfillments({ page, limit, status, search, channel });
    return successResponse(data, requestId);
  }

  if (key === 'fulfillment/health') {
    const data = await client.getFulfillmentHealth();
    return successResponse(data, requestId);
  }

  if (key === 'fulfillment/metrics') {
    const data = await client.getFulfillmentMetrics();
    return successResponse(data, requestId);
  }

  if (key === 'fulfillment/reconciliation') {
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const search = searchParams.get('search') || undefined;
    const channel = searchParams.get('channel') as SalesChannel | undefined;

    const data = await client.getFulfillmentReconciliation({ page, limit, search, channel });
    return successResponse(data, requestId);
  }

  if (
    path[0] === 'fulfillment' &&
    path.length === 2 &&
    path[1] !== 'health' &&
    path[1] !== 'metrics' &&
    path[1] !== 'reconciliation'
  ) {
    const id = path[1];
    if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_FULFILLMENT_ID', requestId);
    const data = await client.getFulfillment(id);
    return successResponse(data, requestId);
  }

  return null;
}
