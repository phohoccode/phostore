import type { NextResponse } from 'next/server';
import {
  isValidSupplierSyncInterval,
  isValidSupplierSyncIntervals,
  type AdminSettingsPatch,
} from '@sumistore/contracts';
import type { AdminBffMutationContext } from './admin-bff-context';
import { readAdminJson } from './admin-bff-json';
import { invalidateLocalWebsiteMaintenanceCache } from './site-maintenance';

function isValidWebsiteMaintenancePatch(value: unknown): boolean {
  if (value === undefined) return true;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.enabled !== 'boolean') return false;
  if (obj.title !== undefined && (typeof obj.title !== 'string' || obj.title.length > 120))
    return false;
  if (obj.message !== undefined && (typeof obj.message !== 'string' || obj.message.length > 600))
    return false;
  if (obj.expectedEndAt !== undefined && obj.expectedEndAt !== null) {
    if (typeof obj.expectedEndAt !== 'string') return false;
    if (obj.expectedEndAt.trim() !== '' && !Number.isFinite(Date.parse(obj.expectedEndAt)))
      return false;
  }
  return true;
}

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
      !isValidWebsiteMaintenancePatch(body.websiteMaintenance) ||
      (body.catalogSyncIntervalSeconds !== undefined &&
        !isValidSupplierSyncInterval(body.catalogSyncIntervalSeconds)) ||
      (body.supplierSyncIntervals !== undefined &&
        !isValidSupplierSyncIntervals(body.supplierSyncIntervals))
    )
      return errorResponse(400, 'INVALID_SETTINGS_PATCH', requestId);
    const data = await client.updateSettings(body);
    invalidateLocalWebsiteMaintenanceCache();
    return successResponse(data, requestId);
  }

  return null;
}
