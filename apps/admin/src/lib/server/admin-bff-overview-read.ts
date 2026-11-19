import { AdminServerAuthError, AdminSessionSecurityError } from '@sumistore/admin-server';
import type { NextResponse } from 'next/server';
import { hasOnlyQueryKeys } from './admin-bff-read-query';
import type { AdminBffContext } from './admin-bff-context';

export async function dispatchOverviewRead(input: AdminBffContext): Promise<NextResponse | null> {
  const { request, key, requestId, client, errorResponse, successResponse } = input;
  if (
    ![
      'badges',
      'overview',
      'overview/revenue-timeline',
      'bot-content',
      'bot-commands',
      'settings',
    ].includes(key)
  )
    return null;
  const searchParams = request.nextUrl.searchParams;
  const queryKeys: Record<string, readonly string[]> = {
    overview: ['from', 'to'],
    'overview/revenue-timeline': ['range', 'channel'],
  };
  if (!hasOnlyQueryKeys(searchParams, queryKeys[key] ?? []))
    return errorResponse(400, 'INVALID_QUERY', requestId);
  // --- BADGES ROUTE ---
  if (key === 'badges') {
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
        if (err instanceof AdminServerAuthError || err instanceof AdminSessionSecurityError) {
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
  if (key === 'overview/revenue-timeline') {
    const channel = searchParams.get('channel') || undefined;
    if (channel && !['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN'].includes(channel))
      return errorResponse(400, 'INVALID_QUERY', requestId);
    const data = await client.getRevenueTimeline(
      searchParams.get('range') ?? 'today',
      channel as 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN' | undefined,
    );
    return successResponse(data, requestId);
  }
  if (key === 'overview') {
    const from = searchParams.get('from') || undefined;
    const to = searchParams.get('to') || undefined;

    const data = await client.getOverview({ from, to });
    return successResponse(data, requestId);
  }

  // --- SETTINGS ROUTE (P07) ---
  if (key === 'bot-content') return successResponse(await client.getBotContent(), requestId);
  if (key === 'bot-commands') return successResponse(await client.getBotCommands(), requestId);
  if (key === 'settings') {
    const data = await client.getSettings();
    return successResponse(data, requestId);
  }

  return null;
}
