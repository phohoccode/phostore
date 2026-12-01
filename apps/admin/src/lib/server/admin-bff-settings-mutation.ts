import type { NextResponse } from 'next/server';
import {
  isValidSupplierSyncInterval,
  isValidSupplierSyncIntervals,
  type AdminSettingsPatch,
} from '@sumistore/contracts';
import type { AdminBffMutationContext } from './admin-bff-context';
import { readAdminJson } from './admin-bff-json';

export async function dispatchSettingsMutation(
  ctx: AdminBffMutationContext,
): Promise<NextResponse | null> {
  const { request, path, requestId, client, errorResponse, successResponse } = ctx;
  if (request.method === 'PATCH' && path.length === 1 && path[0] === 'settings') {
    const contentType = request.headers.get('content-type') || '';
    if (!contentType.includes('application/json'))
      return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
    const body = (await readAdminJson(request)) as AdminSettingsPatch;
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      typeof body.salesMaintenance !== 'boolean' ||
      (body.catalogSyncIntervalSeconds !== undefined &&
        !isValidSupplierSyncInterval(body.catalogSyncIntervalSeconds)) ||
      (body.supplierSyncIntervals !== undefined &&
        !isValidSupplierSyncIntervals(body.supplierSyncIntervals))
    )
      return errorResponse(400, 'INVALID_SETTINGS_PATCH', requestId);
    const data = await client.updateSettings(body);
    return successResponse(data, requestId);
  }

  return null;
}
