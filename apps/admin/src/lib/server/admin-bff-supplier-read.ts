import type { NextResponse } from 'next/server';
import type { AdminBffContext } from './admin-bff-context';
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function dispatchSupplierRead(input: AdminBffContext): Promise<NextResponse | null> {
  const { request, path, key, requestId, client, errorResponse, successResponse } = input;
  const searchParams = request.nextUrl.searchParams;
  if (path[0] === 'suppliers' && path[1] === 'vuavia') {
    const endpoint = path[2];
    const allowedVuavia =
      endpoint === 'products'
        ? ['page', 'size', 'q', 'categoryId', 'sort']
        : ['orders', 'reconciliation'].includes(endpoint) && path.length === 3
          ? ['page', 'size']
          : [];
    if (
      [...searchParams.keys()].some(
        (name) => !allowedVuavia.includes(name) || searchParams.getAll(name).length !== 1,
      )
    )
      return errorResponse(400, 'INVALID_QUERY', requestId);
    const page = searchParams.has('page') ? Number(searchParams.get('page')) : undefined;
    const size = searchParams.has('size') ? Number(searchParams.get('size')) : undefined;
    if (
      (page !== undefined && (!Number.isInteger(page) || page < 0 || page > 9999)) ||
      (size !== undefined && (!Number.isInteger(size) || size < 1 || size > 100))
    )
      return errorResponse(400, 'INVALID_QUERY', requestId);
    const query = {
      ...(page === undefined ? {} : { page }),
      ...(size === undefined ? {} : { size }),
    };
    if (endpoint === 'status' && path.length === 3)
      return successResponse(await client.getVuaviaStatus(), requestId);
    if (endpoint === 'balance' && path.length === 3)
      return successResponse(await client.getVuaviaBalance(), requestId);
    if (endpoint === 'products' && path.length === 3) {
      const sort = searchParams.get('sort');
      if (sort !== null && !['newest', 'price_asc', 'price_desc'].includes(sort))
        return errorResponse(400, 'INVALID_QUERY', requestId);
      return successResponse(
        await client.getVuaviaProducts({
          ...query,
          ...(searchParams.has('q') ? { q: searchParams.get('q')! } : {}),
          ...(searchParams.has('categoryId')
            ? { categoryId: Number(searchParams.get('categoryId')) }
            : {}),
          ...(sort ? { sort: sort as 'newest' | 'price_asc' | 'price_desc' } : {}),
        }),
        requestId,
      );
    }
    if (endpoint === 'orders' && path.length === 3)
      return successResponse(await client.getVuaviaOrders(query), requestId);
    if (endpoint === 'orders' && path.length === 4)
      return successResponse(await client.getVuaviaOrder(Number(path[3])), requestId);
    if (endpoint === 'reconciliation' && path.length === 3)
      return successResponse(await client.getVuaviaReconciliation(query), requestId);
    return errorResponse(404, 'ROUTE_NOT_FOUND', requestId);
  }
  // --- CANBOSO SUPPLIER READ ROUTES (P02/P04) ---
  if (key === 'suppliers/canboso/products') {
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const data = await client.getCanbosoProducts({ page, limit });
    return successResponse(data, requestId);
  }

  if (key === 'suppliers/canboso/balance') {
    const data = await client.getCanbosoBalance();
    return successResponse(data, requestId);
  }

  if (key === 'suppliers/canboso/orders') {
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const data = await client.getCanbosoOrders({ page, limit });
    return successResponse(data, requestId);
  }

  return null;
}
