import type { NextResponse } from 'next/server';
import type { AdminBffMutationContext } from './admin-bff-context';
import { readAdminJson } from './admin-bff-json';
import { uuidPattern } from './admin-bff-validation';
import type { RefundAdminActionInput } from '@sumistore/contracts';

export async function dispatchOrderMutation(
  ctx: AdminBffMutationContext,
): Promise<NextResponse | null> {
  const { request, path, requestId, client, errorResponse, successResponse } = ctx;
  const method = request.method;
  if (method === 'POST') {
    // POST /fulfillment/:id/manual-review or /fulfillment/:id/retry-delivery (P15)
    if (
      path.length === 3 &&
      path[0] === 'fulfillment' &&
      (path[2] === 'manual-review' || path[2] === 'retry-delivery')
    ) {
      const id = path[1];
      if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_FULFILLMENT_ID', requestId);

      const action = path[2];
      const contentType = request.headers.get('content-type') || '';
      if (!contentType.includes('application/json'))
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body: unknown = await readAdminJson(request);
      if (
        typeof body !== 'object' ||
        body === null ||
        Array.isArray(body) ||
        Object.keys(body).length > 0
      ) {
        return errorResponse(400, 'INVALID_BODY', requestId);
      }

      const data =
        action === 'manual-review'
          ? await client.manualReviewFulfillment(id)
          : await client.retryFulfillmentDelivery(id);
      if (
        !data ||
        (action === 'manual-review'
          ? !('review' in data) || data.review !== true
          : !('queued' in data) || data.queued !== true)
      )
        return errorResponse(502, 'MALFORMED_RESPONSE', requestId);
      return successResponse(data, requestId);
    }
    if (path.length === 3 && path[0] === 'order-resolutions') {
      if (
        !uuidPattern.test(path[1]) ||
        ![
          'REVIEW',
          'RECONCILE',
          'PENDING_CONFIRMATION',
          'REFUNDED',
          'REJECTED',
          'RECORD_MANUAL_REFUND',
        ].includes(path[2])
      )
        return errorResponse(400, 'INVALID_RESOLUTION_ACTION', requestId);
      const contentType = request.headers.get('content-type') || '';
      if (!contentType.includes('application/json'))
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      const body = await readAdminJson(request);
      if (!body || typeof body !== 'object' || Array.isArray(body))
        return errorResponse(400, 'INVALID_BODY', requestId);
      const keys = Object.keys(body as Record<string, unknown>);
      if (
        keys.some(
          (key) =>
            ![
              'revision',
              'reference',
              'hash',
              'reason',
              'amountVnd',
              'method',
              'transferredAt',
              'confirmedTransferred',
            ].includes(key),
        )
      )
        return errorResponse(400, 'INVALID_BODY', requestId);
      return successResponse(
        await client.updateOrderResolution(
          path[1],
          path[2],
          body as RefundAdminActionInput & { revision: number },
        ),
        requestId,
      );
    }
  }
  return null;
}
