import type { PaymentStatus, SalesChannel } from '@sumistore/contracts';
import type { NextResponse } from 'next/server';
import type { AdminBffContext } from './admin-bff-context';
import { hasOnlyQueryKeys, uuidPattern } from './admin-bff-read-query';

export async function dispatchPaymentRead(input: AdminBffContext): Promise<NextResponse | null> {
  const { request, path, key, requestId, client, errorResponse, successResponse } = input;
  if (path[0] !== 'payments') return null;
  const searchParams = request.nextUrl.searchParams;
  const queryKeys: Record<string, readonly string[]> = {
    payments: ['page', 'limit', 'status', 'search', 'channel', 'from', 'to', 'dateField'],
    'payments/reconciliation': ['page', 'limit', 'search', 'channel', 'from', 'to', 'dateField'],
  };
  if (!hasOnlyQueryKeys(searchParams, queryKeys[key] ?? []))
    return errorResponse(400, 'INVALID_QUERY', requestId);
  // --- PAYMENTS ROUTES ---
  if (key === 'payments') {
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const status = searchParams.get('status') as PaymentStatus | undefined;
    const search = searchParams.get('search') || undefined;
    const channel = searchParams.get('channel') as SalesChannel | undefined;
    const from = searchParams.get('from') || undefined;
    const to = searchParams.get('to') || undefined;
    const dateField = searchParams.get('dateField') as 'createdAt' | 'paidAt' | undefined;

    const data = await client.listPayments({
      page,
      limit,
      status,
      search,
      channel,
      from,
      to,
      dateField,
    });
    return successResponse(data, requestId);
  }

  if (key === 'payments/summary') {
    const data = await client.getPaymentMetrics();
    return successResponse(data, requestId);
  }

  if (key === 'payments/health') {
    const data = await client.getPaymentHealth();
    return successResponse(data, requestId);
  }

  if (key === 'payments/reconciliation') {
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const search = searchParams.get('search') || undefined;
    const channel = searchParams.get('channel') as SalesChannel | undefined;
    const from = searchParams.get('from') || undefined;
    const to = searchParams.get('to') || undefined;
    const dateField = searchParams.get('dateField') as 'createdAt' | 'paidAt' | undefined;

    const data = await client.getPaymentReconciliation({
      page,
      limit,
      search,
      channel,
      from,
      to,
      dateField,
    });
    return successResponse(data, requestId);
  }

  if (
    path[0] === 'payments' &&
    path.length === 2 &&
    path[1] !== 'summary' &&
    path[1] !== 'health' &&
    path[1] !== 'reconciliation'
  ) {
    const id = path[1];
    if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_PAYMENT_ID', requestId);
    const data = await client.getPayment(id);
    return successResponse(data, requestId);
  }

  return null;
}
