import type { NextResponse } from 'next/server';
import type { CatalogSyncInput, CatalogProductPatch } from '@/lib/admin-data-provider';
import type { AdminBffMutationContext } from './admin-bff-context';
import { dispatchSupplierPost } from './admin-bff-supplier-mutation';
import { readBoundedAdminImage } from './admin-bff-policy';
import { readAdminJson } from './admin-bff-json';
import { uuidPattern } from './admin-bff-validation';

/** Called only after the main BFF has authenticated and protected the mutation. */
export async function dispatchCatalogSupplierPost(
  input: AdminBffMutationContext,
): Promise<NextResponse | null> {
  const {
    request,
    key,
    requestId,
    client,
    errorResponse,
    successResponse,
    invalidatePublicCatalogCache,
  } = input;
  const supplier = await dispatchSupplierPost(input);
  if (supplier) return supplier;
  if (key === 'catalog/sync-runs') {
    const contentType = request.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
    }

    const body = (await readAdminJson(request)) as CatalogSyncInput;
    if (!body || typeof body !== 'object' || !('kind' in body)) {
      return errorResponse(400, 'INVALID_SYNC_INPUT', requestId);
    }
    const data = await client.startCatalogSync(body);
    // The sync runs asynchronously, but invalidating now prevents an old
    // Next data snapshot from surviving the admin action. Public reads are
    // no-store as a second line of defence while the run is in progress.
    invalidatePublicCatalogCache();
    return successResponse(data, requestId);
  }
  return null;
}

/** Protected by the common mutation gateway. */
export async function dispatchCatalogPatch(
  ctx: AdminBffMutationContext,
): Promise<NextResponse | null> {
  const {
    request,
    path,
    requestId,
    client,
    errorResponse,
    successResponse,
    invalidatePublicCatalogCache,
  } = ctx;
  if (path[0] === 'catalog' && path[1] === 'products' && path.length === 3) {
    const id = path[2]!;
    if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_PRODUCT_ID', requestId);
    const contentType = request.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
    }

    const body = (await readAdminJson(request)) as CatalogProductPatch;
    if (!body || typeof body.version !== 'number' || body.version < 1) {
      return errorResponse(400, 'INVALID_PRODUCT_PATCH_VERSION', requestId);
    }

    const data = await client.updateCatalogProduct(id, body);
    invalidatePublicCatalogCache();
    return successResponse(data, requestId);
  }
  return null;
}

export function isWebsiteImagePath(path: string[]): boolean {
  return (
    path.length === 4 &&
    path[0] === 'catalog' &&
    path[1] === 'products' &&
    path[3] === 'website-image' &&
    uuidPattern.test(path[2]!)
  );
}
export async function dispatchWebsiteImage(
  ctx: AdminBffMutationContext,
): Promise<NextResponse | null> {
  const {
    request,
    path,
    requestId,
    client,
    errorResponse,
    successResponse,
    invalidatePublicCatalogCache,
  } = ctx;
  const method = request.method;
  if (!isWebsiteImagePath(path)) return null;
  try {
    const version = request.headers.get('if-match');
    if (
      !version ||
      !/^"[1-9][0-9]{0,9}"$/.test(version) ||
      Number(version.slice(1, -1)) > 2147483646
    )
      return errorResponse(400, 'PRODUCT_IMAGE_VERSION_REQUIRED', requestId);
    let data;
    if (method === 'PUT') {
      const contentType = request.headers.get('content-type') || '';
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(contentType))
        return errorResponse(415, 'PRODUCT_IMAGE_INVALID_TYPE', requestId);
      const bytes = await readBoundedAdminImage(request);
      if (!bytes.length) return errorResponse(400, 'PRODUCT_IMAGE_INVALID', requestId);
      data = await client.uploadCatalogProductImage(
        path[2]!,
        Number(version.slice(1, -1)),
        bytes,
        contentType,
      );
    } else {
      const body = await readBoundedAdminImage(request, 0);
      if (body.length) return errorResponse(400, 'PRODUCT_IMAGE_BODY_PROHIBITED', requestId);
      data = await client.removeCatalogProductImage(path[2]!, Number(version.slice(1, -1)));
    }
    invalidatePublicCatalogCache();
    return successResponse(data, requestId);
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'PRODUCT_IMAGE_TOO_LARGE')
      return errorResponse(
        method === 'PUT' ? 413 : 400,
        method === 'PUT' ? 'PRODUCT_IMAGE_TOO_LARGE' : 'PRODUCT_IMAGE_BODY_PROHIBITED',
        requestId,
      );
    throw err;
  }
}
