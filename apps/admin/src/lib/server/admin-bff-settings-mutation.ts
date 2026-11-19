import type { NextResponse } from 'next/server';
import type { AdminBffMutationContext } from './admin-bff-context';
import { readAdminJson } from './admin-bff-json';
import type { AdminSettingsPatch } from '@sumistore/contracts';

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
      typeof body.salesMaintenance !== 'boolean' ||
      (body.catalogSyncIntervalSeconds !== undefined &&
        (!Number.isInteger(body.catalogSyncIntervalSeconds) ||
          ![0, 300, 600, 900, 1800, 3600].includes(body.catalogSyncIntervalSeconds)))
    )
      return errorResponse(400, 'INVALID_SETTINGS_PATCH', requestId);
    const data = await client.updateSettings(body);
    return successResponse(data, requestId);
  }

  return null;
}
