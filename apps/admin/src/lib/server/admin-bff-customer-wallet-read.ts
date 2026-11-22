import type { NextResponse } from 'next/server';
import type { AdminBffContext } from './admin-bff-context';
import { hasOnlyQueryKeys } from './admin-bff-read-query';
import { uuidPattern } from './admin-bff-validation';
import { requireSession } from './session';
import './workspace-env';

const API_ORIGIN =
  process.env.ADMIN_API_ORIGIN || process.env.INTERNAL_API_BASE_URL || 'http://127.0.0.1:3001';

export async function dispatchCustomerWalletRead(
  input: AdminBffContext,
): Promise<NextResponse | null> {
  const { request, path, key, requestId, errorResponse, successResponse } = input;
  const accountDetail = path[0] === 'wallet-accounts' && path.length === 2;

  if (
    key !== 'wallets' &&
    key !== 'wallet-transactions' &&
    key !== 'wallet-reconciliation' &&
    key !== 'wallet-accounts' &&
    !accountDetail
  ) {
    return null;
  }

  const searchParams = request.nextUrl.searchParams;
  const allowedQueryKeys: Record<string, readonly string[]> = {
    wallets: ['limit', 'status', 'customerId', 'from', 'to'],
    'wallet-transactions': ['limit', 'operationType', 'customerId', 'from', 'to'],
    'wallet-reconciliation': [],
    'wallet-accounts': ['limit'],
  };

  if (accountDetail && !uuidPattern.test(path[1] ?? ''))
    return errorResponse(400, 'INVALID_WALLET_ID', requestId);
  if (!hasOnlyQueryKeys(searchParams, accountDetail ? [] : allowedQueryKeys[key] ?? [])) {
    return errorResponse(400, 'INVALID_QUERY', requestId);
  }

  try {
    const session = await requireSession(request);
    const target = new URL(
      accountDetail ? '/admin/wallet-accounts/' + path[1] : '/admin/' + key,
      API_ORIGIN,
    );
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
