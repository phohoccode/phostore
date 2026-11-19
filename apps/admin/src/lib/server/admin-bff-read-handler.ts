import { NextRequest, NextResponse } from 'next/server';
import { AdminServerAuthError, AdminSessionSecurityError } from '@sumistore/admin-server';
import type { AdminServerClient } from '@sumistore/admin-server';
import { isSupplierId, type CatalogSupplierId } from '@sumistore/contracts';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type ErrorResponse = (
  status: number,
  code: string,
  requestId: string,
  extra?: { reasonCodes?: string[] },
) => NextResponse;

type SuccessResponse = <T>(data: T, requestId: string, extraHeaders?: HeadersInit) => NextResponse;

export async function dispatchAdminReadRoute(input: {
  request: NextRequest;
  path: string[];
  key: string;
  requestId: string;
  client: AdminServerClient;
  errorResponse: ErrorResponse;
  successResponse: SuccessResponse;
}): Promise<NextResponse> {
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
  if (key === 'discount-codes') {
    if (searchParams.has('active') && !['true', 'false'].includes(searchParams.get('active')!))
      return errorResponse(400, 'INVALID_QUERY', requestId);
    if (
      [...searchParams.keys()].some(
        (name) =>
          !['page', 'limit', 'visibility', 'active'].includes(name) ||
          searchParams.getAll(name).length !== 1,
      )
    )
      return errorResponse(400, 'INVALID_QUERY', requestId);
    return successResponse(
      await client.listDiscountCodes({
        page: searchParams.has('page') ? Number(searchParams.get('page')) : undefined,
        limit: searchParams.has('limit') ? Number(searchParams.get('limit')) : undefined,
        visibility: (searchParams.get('visibility') || undefined) as
          'PUBLIC' | 'PRIVATE' | undefined,
        active: (searchParams.get('active') || undefined) as 'true' | 'false' | undefined,
      }),
      requestId,
    );
  }
  if (path[0] === 'discount-codes' && path.length === 2) {
    if (!uuidPattern.test(path[1])) return errorResponse(400, 'INVALID_ID', requestId);
    return successResponse(await client.getDiscountCode(path[1]), requestId);
  }
  const catalogQueryKeys: Record<string, string[]> = {
    'catalog/suppliers': [],
    'catalog/products': ['page', 'limit', 'search', 'categoryId', 'status', 'sort', 'supplierId'],
    'catalog/products/stats': ['supplierId', 'search', 'categoryId'],
    'catalog/categories': ['supplierId'],
    'catalog/offers': ['supplierId', 'search', 'imported', 'page', 'limit'],
  };
  if (key === 'announcements') {
    const allowedAnnouncement = ['page', 'limit', 'status', 'kind', 'placement', 'search'];
    if (
      [...searchParams.keys()].some(
        (name) => !allowedAnnouncement.includes(name) || searchParams.getAll(name).length !== 1,
      )
    )
      return errorResponse(400, 'INVALID_QUERY', requestId);
    return successResponse(
      await client.listAnnouncements({
        page: searchParams.get('page') ? Number(searchParams.get('page')) : undefined,
        limit: searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined,
        status: (searchParams.get('status') as any) || undefined,
        kind: (searchParams.get('kind') as any) || undefined,
        placement: (searchParams.get('placement') as any) || undefined,
        search: searchParams.get('search') || undefined,
      }),
      requestId,
    );
  }
  if (path[0] === 'announcements' && path.length === 2) {
    if (!uuidPattern.test(path[1])) return errorResponse(400, 'INVALID_ANNOUNCEMENT_ID', requestId);
    return successResponse(await client.getAnnouncement(path[1]), requestId);
  }
  const allowed = catalogQueryKeys[key] ?? (key.startsWith('catalog/suppliers/') ? [] : undefined);
  if (
    allowed &&
    [...searchParams.keys()].some(
      (name) => !allowed.includes(name) || searchParams.getAll(name).length !== 1,
    )
  )
    return errorResponse(400, 'INVALID_QUERY', requestId);
  const supplierId = searchParams.get('supplierId');
  // The BFF keeps its public filter closed to sources with a complete Admin
  // presentation. The server registry remains the source of truth for API
  // validation and the catalog/suppliers discovery endpoint.
  if (allowed && supplierId !== null && !['sumistore', 'canboso', 'vuavia'].includes(supplierId))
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

  // --- PAYMENTS ROUTES ---
  if (key === 'payments') {
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const status = searchParams.get('status') as any;
    const search = searchParams.get('search') || undefined;
    const channel = searchParams.get('channel') as any;
    const from = searchParams.get('from') || undefined;
    const to = searchParams.get('to') || undefined;
    const dateField = searchParams.get('dateField') as any;

    const data = await client.listPayments({
      page,
      limit,
      status,
      search,
      channel,
      from,
      to,
      dateField,
    });
    return successResponse(data, requestId);
  }

  if (key === 'payments/summary') {
    const data = await client.getPaymentMetrics();
    return successResponse(data, requestId);
  }

  if (key === 'payments/health') {
    const data = await client.getPaymentHealth();
    return successResponse(data, requestId);
  }

  if (key === 'payments/reconciliation') {
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const search = searchParams.get('search') || undefined;
    const channel = searchParams.get('channel') as any;
    const from = searchParams.get('from') || undefined;
    const to = searchParams.get('to') || undefined;
    const dateField = searchParams.get('dateField') as any;

    const data = await client.getPaymentReconciliation({
      page,
      limit,
      search,
      channel,
      from,
      to,
      dateField,
    });
    return successResponse(data, requestId);
  }

  if (
    path[0] === 'payments' &&
    path.length === 2 &&
    path[1] !== 'summary' &&
    path[1] !== 'health' &&
    path[1] !== 'reconciliation'
  ) {
    const id = path[1];
    if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_PAYMENT_ID', requestId);
    const data = await client.getPayment(id);
    return successResponse(data, requestId);
  }

  // --- FULFILLMENT ROUTES ---
  if (key === 'fulfillment') {
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const status = searchParams.get('status') as any;
    const search = searchParams.get('search') || undefined;
    const channel = searchParams.get('channel') as any;

    const data = await client.listFulfillments({ page, limit, status, search, channel });
    return successResponse(data, requestId);
  }

  if (key === 'fulfillment/health') {
    const data = await client.getFulfillmentHealth();
    return successResponse(data, requestId);
  }

  if (key === 'fulfillment/metrics') {
    const data = await client.getFulfillmentMetrics();
    return successResponse(data, requestId);
  }

  if (key === 'fulfillment/reconciliation') {
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const search = searchParams.get('search') || undefined;
    const channel = searchParams.get('channel') as any;

    const data = await client.getFulfillmentReconciliation({ page, limit, search, channel });
    return successResponse(data, requestId);
  }

  if (
    path[0] === 'fulfillment' &&
    path.length === 2 &&
    path[1] !== 'health' &&
    path[1] !== 'metrics' &&
    path[1] !== 'reconciliation'
  ) {
    const id = path[1];
    if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_FULFILLMENT_ID', requestId);
    const data = await client.getFulfillment(id);
    return successResponse(data, requestId);
  }

  // --- ORDERS ROUTES (P07) ---
  if (key === 'orders') {
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const status = searchParams.get('status') || undefined;
    const search = searchParams.get('search') || undefined;
    const from = searchParams.get('from') || undefined;
    const to = searchParams.get('to') || undefined;
    const channel = searchParams.get('channel') as
      'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN' | undefined;
    const dateField = searchParams.get('dateField') as 'createdAt' | 'paidAt' | undefined;
    const sort = searchParams.get('sort') as 'createdAt' | 'amountVnd' | undefined;
    const direction = searchParams.get('direction') as 'asc' | 'desc' | undefined;

    const publicCode = searchParams.get('publicCode') || undefined;
    const data = await client.listOrders({
      page,
      limit,
      status,
      search,
      publicCode,
      from,
      to,
      channel,
      dateField,
      sort,
      direction,
    });
    return successResponse(data, requestId);
  }

  if (path[0] === 'orders' && path.length === 2) {
    const id = path[1];
    if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_ORDER_ID', requestId);
    const data = await client.getOrder(id);
    return successResponse(data, requestId);
  }

  if (key === 'order-resolutions') {
    const status = searchParams.get('status') || undefined;
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const overdueValue = searchParams.get('overdue');
    if (overdueValue !== null && overdueValue !== 'true' && overdueValue !== 'false')
      return errorResponse(400, 'INVALID_QUERY', requestId);
    const overdue = overdueValue === 'true' ? true : undefined;
    const channel = searchParams.get('channel') as any;
    return successResponse(
      await client.listOrderResolutions({ status, page, limit, overdue, channel }),
      requestId,
    );
  }
  if (path[0] === 'order-resolutions' && path.length === 2) {
    if (!uuidPattern.test(path[1])) return errorResponse(400, 'INVALID_ORDER_ID', requestId);
    return successResponse(await client.getOrderResolution(path[1]), requestId);
  }

  // --- CUSTOMERS ROUTES (P07) ---
  if (key === 'customers') {
    const page = searchParams.get('page') ? Number(searchParams.get('page')) : undefined;
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;
    const search = searchParams.get('search') || undefined;
    const from = searchParams.get('from') || undefined;
    const to = searchParams.get('to') || undefined;
    const channel = searchParams.get('channel') as any;

    const data = await client.listCustomers({ page, limit, search, from, to, channel });
    return successResponse(data, requestId);
  }

  if (path[0] === 'customers' && path.length === 2) {
    const id = path[1];
    if (!uuidPattern.test(id)) return errorResponse(400, 'INVALID_CUSTOMER_ID', requestId);
    const data = await client.getCustomer(id);
    return successResponse(data, requestId);
  }

  // --- BADGES ROUTE ---
  if (key === 'badges') {
    const [ordersRes, paymentsRes, fulfillmentRes, walletRes] = await Promise.allSettled([
      client.listOrders({ status: 'ATTENTION', limit: 1 }),
      client.getPaymentMetrics(),
      client.getFulfillmentMetrics(),
      client.getWallet(),
    ]);

    const results = [ordersRes, paymentsRes, fulfillmentRes, walletRes];
    for (const result of results) {
      if (result.status === 'rejected') {
        const err = result.reason;
        if (err instanceof AdminServerAuthError || err instanceof AdminSessionSecurityError) {
          throw err;
        }
      }
    }

    if (results.every((result) => result.status === 'rejected')) {
      throw (ordersRes as PromiseRejectedResult).reason;
    }

    return successResponse(
      {
        attentionCount: ordersRes.status === 'fulfilled' ? ordersRes.value.total : null,
        paymentReviewCount:
          paymentsRes.status === 'fulfilled' ? paymentsRes.value.reviewCount : null,
        fulfillmentAttentionCount:
          fulfillmentRes.status === 'fulfilled' ? fulfillmentRes.value.reviewCount : null,
        isLowBalance:
          walletRes.status === 'fulfilled' ? walletRes.value.isLowBalance === true : null,
      },
      requestId,
    );
  }

  // --- OVERVIEW ROUTE (P07) ---
  if (key === 'overview/revenue-timeline') {
    if (Array.from(searchParams.keys()).some((key) => key !== 'range' && key !== 'channel'))
      return errorResponse(400, 'INVALID_QUERY', requestId);
    const channel = searchParams.get('channel') || undefined;
    if (channel && !['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN'].includes(channel))
      return errorResponse(400, 'INVALID_QUERY', requestId);
    const data = await client.getRevenueTimeline(
      searchParams.get('range') ?? 'today',
      channel as 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN' | undefined,
    );
    return successResponse(data, requestId);
  }
  if (key === 'overview') {
    const from = searchParams.get('from') || undefined;
    const to = searchParams.get('to') || undefined;

    const data = await client.getOverview({ from, to });
    return successResponse(data, requestId);
  }

  // --- SETTINGS ROUTE (P07) ---
  if (key === 'bot-content') return successResponse(await client.getBotContent(), requestId);
  if (key === 'bot-commands') return successResponse(await client.getBotCommands(), requestId);
  if (key === 'settings') {
    const data = await client.getSettings();
    return successResponse(data, requestId);
  }

  // Không nằm trong danh mục allowlist -> 404
  return errorResponse(404, 'ADMIN_ROUTE_NOT_FOUND', requestId);
}
