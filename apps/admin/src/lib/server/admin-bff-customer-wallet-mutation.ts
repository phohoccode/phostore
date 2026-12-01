import type { NextResponse } from 'next/server';
import { isValidWalletRefundOrderRef } from '@sumistore/contracts';
import type { AdminBffMutationContext } from './admin-bff-context';
import { readAdminJson } from './admin-bff-json';
import { requireSession } from './session';
import './workspace-env';

const API_ORIGIN =
  process.env.ADMIN_API_ORIGIN || process.env.INTERNAL_API_BASE_URL || 'http://127.0.0.1:3001';

export async function dispatchCustomerWalletMutation(
  ctx: AdminBffMutationContext,
): Promise<NextResponse | null> {
  const { request, path, requestId, errorResponse, successResponse } = ctx;
  const method = request.method;

  if (method === 'POST') {
    // POST /wallet/orders/:id/refund (Owner only)
    if (
      path.length === 4 &&
      path[0] === 'wallet' &&
      path[1] === 'orders' &&
      path[3] === 'refund'
    ) {
      const session = await requireSession(request);
      if (session.role.toLowerCase() !== 'owner') {
        return errorResponse(403, 'OWNER_REQUIRED', requestId);
      }

      const id = decodeURIComponent(path[2]);
      if (!isValidWalletRefundOrderRef(id)) {
        return errorResponse(400, 'INVALID_ORDER_ID', requestId);
      }

      const contentType = request.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      }

      const body = (await readAdminJson(request)) as { reason?: unknown } | null;
      const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
      if (reason.length < 3 || reason.length > 500) {
        return errorResponse(422, 'INVALID_WALLET_REFUND', requestId);
      }

      try {
        const target = new URL(`/admin/wallet/orders/${encodeURIComponent(id)}/refund`, API_ORIGIN);
        const response = await fetch(target, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${session.accessToken}`,
            'content-type': 'application/json',
            accept: 'application/json',
          },
          body: JSON.stringify({ reason }),
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        });

        const json = (await response.json()) as { data?: unknown; error?: { code?: string } };

        if (!response.ok || !json || json.error) {
          const code = json?.error?.code || 'WALLET_REFUND_FAILED';
          return errorResponse(response.status >= 400 ? response.status : 502, code, requestId);
        }

        return successResponse(json.data, requestId);
      } catch {
        return errorResponse(503, 'WALLET_ADMIN_UNAVAILABLE', requestId);
      }
    }
  }

  return null;
}
