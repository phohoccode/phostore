import type { NextResponse } from 'next/server';
import type { AdminBffContext } from './admin-bff-context';
import { hasOnlyQueryKeys } from './admin-bff-read-query';
import { requireSession } from './session';
import './workspace-env';

const API_ORIGIN =
  process.env.ADMIN_API_ORIGIN || process.env.INTERNAL_API_BASE_URL || 'http://127.0.0.1:3001';

export async function dispatchCustomerWalletRead(
  input: AdminBffContext,
): Promise<NextResponse | null> {
  const { request, key, requestId, errorResponse, successResponse } = input;

  if (
    key !== 'wallets' &&
    key !== 'wallet-transactions' &&
    key !== 'wallet-reconciliation'
  ) {
    return null;
  }

  const searchParams = request.nextUrl.searchParams;
  const allowedQueryKeys: Record<string, readonly string[]> = {
    wallets: ['limit', 'status'],
    'wallet-transactions': ['limit'],
    'wallet-reconciliation': [],
  };

  if (!hasOnlyQueryKeys(searchParams, allowedQueryKeys[key] ?? [])) {
    return errorResponse(400, 'INVALID_QUERY', requestId);
  }

  try {
    const session = await requireSession(request);
    const target = new URL(`/admin/${key}`, API_ORIGIN);
    target.search = searchParams.toString();

    const response = await fetch(target, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${session.accessToken}`,
        accept: 'application/json',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });

    const json = (await response.json()) as { data?: unknown; error?: { code?: string } };

    if (!response.ok || !json || json.error) {
      const code = json?.error?.code || 'WALLET_ADMIN_UNAVAILABLE';
      return errorResponse(response.status >= 400 ? response.status : 503, code, requestId);
    }

    return successResponse(json.data, requestId);
  } catch {
    return errorResponse(503, 'WALLET_ADMIN_UNAVAILABLE', requestId);
  }
}
