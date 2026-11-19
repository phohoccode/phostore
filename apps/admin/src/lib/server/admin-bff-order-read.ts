import type { SalesChannel } from '@sumistore/contracts';
import type { NextResponse } from 'next/server';
import type { AdminBffContext } from './admin-bff-context';
import { hasOnlyQueryKeys, uuidPattern } from './admin-bff-read-query';

export async function dispatchOrderRead(input: AdminBffContext): Promise<NextResponse | null> {
  const { request, path, key, requestId, client, errorResponse, successResponse } = input;
  if (!['orders', 'order-resolutions', 'customers'].includes(path[0])) return null;
  const searchParams = request.nextUrl.searchParams;
  const queryKeys: Record<string, readonly string[]> = {
    orders: [
      'page',
      'limit',
      'status',
      'search',
      'publicCode',
      'from',
      'to',
      'channel',
      'dateField',
      'sort',
      'direction',
    ],
    'order-resolutions': ['status', 'page', 'limit', 'overdue', 'channel'],
    customers: ['page', 'limit', 'search', 'from', 'to', 'channel'],
  };
  if (!hasOnlyQueryKeys(searchParams, queryKeys[key] ?? []))
    return errorResponse(400, 'INVALID_QUERY', requestId);
  // --- ORDERS ROUTES (P07) ---
  if (key === 'orders') {
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const status = searchParams.get('status') || undefined;
    const search = searchParams.get('search') || undefined;
    const from = searchParams.get('from') || undefined;
    const to = searchParams.get('to') || undefined;
    const channel = searchParams.get('channel') as
      'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN' | undefined;
    const dateField = searchParams.get('dateField') as 'createdAt' | 'paidAt' | undefined;
    const sort = searchParams.get('sort') as 'createdAt' | 'amountVnd' | undefined;
    const direction = searchParams.get('direction') as 'asc' | 'desc' | undefined;

    const publicCode = searchParams.get('publicCode') || undefined;
    const data = await client.listOrders({
      page,
      limit,
      status,
      search,
      publicCode,
      from,
      to,
      channel,
      dateField,
      sort,
      direction,
    });
    return successResponse(data, requestId);
  }

  if (path[0] === 'orders' && path.length === 2) {
    const id = path[1];
    if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_ORDER_ID', requestId);
    const data = await client.getOrder(id);
    return successResponse(data, requestId);
  }

  if (key === 'order-resolutions') {
    const status = searchParams.get('status') || undefined;
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const overdueValue = searchParams.get('overdue');
    if (overdueValue !== null && overdueValue !== 'true' && overdueValue !== 'false')
      return errorResponse(400, 'INVALID_QUERY', requestId);
    const overdue = overdueValue === 'true' ? true : undefined;
    const channel = searchParams.get('channel') as SalesChannel | undefined;
    return successResponse(
      await client.listOrderResolutions({ status, page, limit, overdue, channel }),
      requestId,
    );
  }
  if (path[0] === 'order-resolutions' && path.length === 2) {
    if (!uuidPattern.test(path[1])) return errorResponse(400, 'INVALID_ORDER_ID', requestId);
    return successResponse(await client.getOrderResolution(path[1]), requestId);
  }

  // --- CUSTOMERS ROUTES (P07) ---
  if (key === 'customers') {
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const search = searchParams.get('search') || undefined;
    const from = searchParams.get('from') || undefined;
    const to = searchParams.get('to') || undefined;
    const channel = searchParams.get('channel') as SalesChannel | undefined;

    const data = await client.listCustomers({ page, limit, search, from, to, channel });
    return successResponse(data, requestId);
  }

  if (path[0] === 'customers' && path.length === 2) {
    const id = path[1];
    if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_CUSTOMER_ID', requestId);
    const data = await client.getCustomer(id);
    return successResponse(data, requestId);
  }

  return null;
}
