import type { NextResponse } from 'next/server';
import type { AdminBffContext } from './admin-bff-context';
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
import { isSupplierId, type CatalogSupplierId } from '@sumistore/contracts';
export async function dispatchCatalogRead(input: AdminBffContext): Promise<NextResponse | null> {
  const { request, path, key, requestId, client, errorResponse, successResponse } = input;
  const searchParams = request.nextUrl.searchParams;
  if (path[0] !== 'catalog' && key !== 'supplier/wallet') return null;
  const catalogQueryKeys: Record<string, string[]> = {
    'catalog/suppliers': [],
    'catalog/products': ['page', 'limit', 'search', 'categoryId', 'status', 'sort', 'supplierId'],
    'catalog/products/stats': ['supplierId', 'search', 'categoryId'],
    'catalog/categories': ['supplierId'],
    'catalog/offers': ['supplierId', 'search', 'imported', 'page', 'limit'],
  };
  const allowed = catalogQueryKeys[key] ?? (key.startsWith('catalog/suppliers/') ? [] : undefined);
  if (
    allowed &&
    [...searchParams.keys()].some(
      (name) => !allowed.includes(name) || searchParams.getAll(name).length !== 1,
    )
  )
    return errorResponse(400, 'INVALID_QUERY', requestId);
  const supplierId = searchParams.get('supplierId');
  // Format only: backend registry remains authoritative for membership.
  if (allowed && supplierId !== null && !isSupplierId(supplierId))
    return errorResponse(400, 'INVALID_QUERY', requestId);
  if (
    key === 'catalog/offers' &&
    searchParams.has('imported') &&
    !['true', 'false'].includes(searchParams.get('imported')!)
  )
    return errorResponse(400, 'INVALID_QUERY', requestId);
  // --- CATALOG ROUTES ---
  if (key === 'catalog/suppliers') {
    return successResponse(await client.getSupplierIds(), requestId);
  }
  if (key === 'catalog/categories') {
    const data = await client.getCatalogCategories({
      supplierId: (searchParams.get('supplierId') || undefined) as CatalogSupplierId | undefined,
    });
    return successResponse(data, requestId);
  }

  if (key === 'catalog/offers') {
    const data = await client.getCatalogOffers({
      supplierId: (searchParams.get('supplierId') || undefined) as CatalogSupplierId | undefined,
      search: searchParams.get('search') || undefined,
      imported: (searchParams.get('imported') || undefined) as 'true' | 'false' | undefined,
      page: searchParams.get('page') ? Number(searchParams.get('page')) : undefined,
      limit: searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined,
    });
    return successResponse(data, requestId);
  }
  if (
    path[0] === 'catalog' &&
    path[1] === 'suppliers' &&
    path.length === 4 &&
    path[3] === 'health'
  ) {
    // Shape check only; the API enforces registry membership fail-closed.
    if (!isSupplierId(path[2])) return errorResponse(400, 'INVALID_SUPPLIER_ID', requestId);
    return successResponse(
      await client.getCatalogSupplierHealth(path[2] as CatalogSupplierId),
      requestId,
    );
  }

  if (key === 'catalog/products') {
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const search = searchParams.get('search') || undefined;
    const categoryId = searchParams.get('categoryId') || undefined;
    const status = searchParams.get('status') as any;
    const sort = searchParams.get('sort') as any;
    const supplierId = (searchParams.get('supplierId') || undefined) as
      CatalogSupplierId | undefined;

    const data = await client.getCatalogProducts({
      page,
      limit,
      search,
      categoryId,
      status,
      sort,
      supplierId,
    });
    return successResponse(data, requestId);
  }

  if (key === 'catalog/products/stats') {
    const supplierId = (searchParams.get('supplierId') || undefined) as
      CatalogSupplierId | undefined;
    const data = await client.getCatalogProductStats({
      supplierId,
      search: searchParams.get('search') || undefined,
      categoryId: searchParams.get('categoryId') || undefined,
    });
    return successResponse(data, requestId);
  }

  if (path[0] === 'catalog' && path[1] === 'products' && path.length === 3) {
    const id = path[2];
    if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_PRODUCT_ID', requestId);
    const data = await client.getCatalogProduct(id);
    return successResponse(data, requestId);
  }

  if (key === 'catalog/sync-runs') {
    const data = await client.getCatalogSyncRuns();
    return successResponse(data, requestId);
  }

  if (path[0] === 'catalog' && path[1] === 'sync-runs' && path.length === 3) {
    const id = path[2];
    if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_SYNC_ID', requestId);
    const data = await client.getCatalogSyncRun(id);
    return successResponse(data, requestId);
  }

  if (key === 'catalog/health') {
    const data = await client.getCatalogHealth();
    return successResponse(data, requestId);
  }

  if (key === 'supplier/wallet') {
    const data = await client.getWallet();
    return successResponse(data, requestId);
  }

  return errorResponse(404, 'ADMIN_ROUTE_NOT_FOUND', requestId);
}
