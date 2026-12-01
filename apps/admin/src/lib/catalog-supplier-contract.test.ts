import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminServerClient } from '@sumistore/admin-server';
import { LiveAdminDataProvider } from './admin-data-provider';
import { dispatchAdminReadRoute } from './server/admin-bff-read-handler';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SupplierBadge } from '../components/StatusBadge';

test('provider forwards supplier scope, abort options, source ids and CSRF-protected mutations', async () => {
  const original = globalThis.fetch;
  const calls: { url: string; method: string; csrf: string | null; body: unknown }[] = [];
  globalThis.fetch = async (url, init) => {
    calls.push({
      url: String(url),
      method: init?.method ?? 'GET',
      csrf: new Headers(init?.headers).get('x-csrf-token'),
      body: init?.body,
    });
    return Response.json({ data: { total: 0, items: [] }, requestId: 'catalog-test' });
  };
  try {
    const provider = new LiveAdminDataProvider('test-csrf');
    const options = { signal: new AbortController().signal };
    await provider.getCatalogProducts({ supplierId: 'canboso', page: 2 });
    await provider.getCatalogProductStats({ supplierId: 'canboso', search: 'sample' }, options);
    await provider.getCatalogProductStats(options);
    await provider.getCatalogOffers({ supplierId: 'canboso', imported: 'false', limit: 25 });
    await provider.getCatalogCategories({ supplierId: 'canboso' }, options);
    await provider.getCatalogSupplierHealth('canboso', options);
    await provider.syncCatalogSupplier('canboso', options);
    const urls = calls.map((c) => c.url);
    assert.match(urls[0]!, /page=2&supplierId=canboso/);
    assert.equal(urls[1], '/api/admin/catalog/products/stats?supplierId=canboso&search=sample');
    assert.equal(urls[2], '/api/admin/catalog/products/stats');
    assert.equal(urls[3], '/api/admin/catalog/offers?supplierId=canboso&imported=false&limit=25');
    assert.equal(urls[4], '/api/admin/catalog/categories?supplierId=canboso');
    assert.equal(urls[5], '/api/admin/catalog/suppliers/canboso/health');
    assert.equal(urls[6], '/api/admin/catalog/suppliers/canboso/sync');
    for (const call of calls.slice(6)) {
      assert.equal(call.method, 'POST');
      assert.equal(call.csrf, 'test-csrf');
      assert.equal(call.body, '{}');
    }
  } finally {
    globalThis.fetch = original;
  }
});

test('BFF reads preserve catalog scope and reject unknown, duplicate or invalid filter keys', async () => {
  const requests: URL[] = [];
  const client = createAdminServerClient({
    apiOrigin: 'http://127.0.0.1:3001',
    session: { getAccessToken: async () => 'synthetic-test-token-1234567890' },
    fetchImpl: async (url: RequestInfo | URL) => {
      requests.push(new URL(String(url)));
      return Response.json({ data: { total: 0, items: [] } });
    },
  });
  const read = (suffix: string) => {
    const request = new NextRequest(`https://admin.test/api/admin/${suffix}`);
    const key = new URL(request.url).pathname.replace('/api/admin/', '');
    return dispatchAdminReadRoute({
      request,
      key,
      path: key.split('/'),
      requestId: 'test',
      client,
      errorResponse: (status, code) => NextResponse.json({ error: { code } }, { status }),
      successResponse: (data) => NextResponse.json({ data }),
    });
  };
  assert.equal((await read('catalog/products?supplierId=canboso&page=2')).status, 200);
  assert.equal(requests[0]!.searchParams.get('supplierId'), 'canboso');
  assert.equal(requests[0]!.searchParams.get('page'), '2');
  await read('catalog/products/stats?supplierId=canboso&search=test');
  assert.equal(requests[1]!.searchParams.get('search'), 'test');
  await read('catalog/offers?supplierId=canboso&imported=false');
  assert.equal(requests[2]!.searchParams.get('imported'), 'false');
  await read('catalog/suppliers/canboso/health');
  assert.equal(requests[3]!.pathname, '/admin/catalog/suppliers/canboso/health');
  assert.equal((await read('catalog/products?supplierId=fourth')).status, 200);
  assert.equal(requests.at(-1)!.searchParams.get('supplierId'), 'fourth');
  assert.equal((await read('catalog/suppliers/fourth/health')).status, 200);
  assert.equal(requests.at(-1)!.pathname, '/admin/catalog/suppliers/fourth/health');
  const before = requests.length;
  for (const path of [
    'catalog/products?supplierId=..%2Funknown',
    'catalog/products?supplierId=canboso&supplierId=sumistore',
    'catalog/products?supplier=canboso',
    'catalog/offers?imported=yes',
    'catalog/suppliers/canboso/health?raw=true',
  ])
    assert.equal((await read(path)).status, 400, path);
  assert.equal(requests.length, before);
});

test('productView correctly preserves multi-supplier attributes, instructions, and stock differentiation', async () => {
  const { productView } = await import('./product-view');

  // CanBoSo product with usageInstructions, warrantyPolicy, and stock 0
  const canbosoZeroStock = productView({
    id: 'prod-cb-123',
    title: 'CanBoSo Chat Service',
    description: 'Auto-synced from CanBoSo',
    categoryId: null,
    categoryName: 'Dịch vụ AI',
    salePriceVnd: 50000,
    supplierCostVnd: 35000,
    availableStock: 0,
    stockStatus: 'UNKNOWN', // should be detected as OUT_OF_STOCK because availableStock === 0
    status: 'ACTIVE',
    isPublished: true,
    effectiveSellable: false,
    lastSyncedAt: '2026-11-16T12:00:00Z',
    updatedAt: '2026-11-16T12:00:00Z',
    version: 3,
    sortOrder: 0,
    marginVnd: 15000,
    marginBps: 3000,
    minimumMarginBps: 1500,
    warnings: [],
    supplier: { externalId: 'cb-offer-1', title: 'CanBoSo API', description: null, active: true },
    supplierId: 'canboso',
    productType: 'slot',
    usageInstructions: 'Đăng nhập tại canboso.vn bằng email đã mua.',
    warrantyPolicy: 'Bảo hành 1 đổi 1 trong 30 ngày.',
  });

  assert.equal(canbosoZeroStock.id, 'prod-cb-123');
  assert.equal(canbosoZeroStock.supplierId, 'canboso');
  assert.equal(canbosoZeroStock.productType, 'slot');
  assert.equal(canbosoZeroStock.usageInstructions, 'Đăng nhập tại canboso.vn bằng email đã mua.');
  assert.equal(canbosoZeroStock.warrantyPolicy, 'Bảo hành 1 đổi 1 trong 30 ngày.');
  assert.equal(canbosoZeroStock.availableStock, 0);

  // CanBoSo product newly synced (unpriced, unpublished, null stock)
  const canbosoNew = productView({
    id: 'prod-cb-new',
    title: 'CanBoSo New Item',
    description: null,
    categoryId: null,
    categoryName: 'Chưa phân loại',
    salePriceVnd: null,
    supplierCostVnd: 12000,
    availableStock: null,
    stockStatus: 'UNKNOWN',
    status: 'DISABLED',
    isPublished: false,
    effectiveSellable: false,
    lastSyncedAt: '2026-11-16T14:00:00Z',
    updatedAt: '2026-11-16T14:00:00Z',
    version: 1,
    sortOrder: 0,
    marginVnd: null,
    marginBps: null,
    minimumMarginBps: 1500,
    warnings: [],
    supplier: { externalId: 'cb-offer-99', title: 'CanBoSo API', description: null, active: true },
    supplierId: 'canboso',
  });

  assert.equal(canbosoNew.isPublished, false);
  assert.equal(canbosoNew.salePriceVnd, null);
  assert.equal(canbosoNew.isPriceConfigured, false);
  assert.equal(canbosoNew.availableStock, null);
  assert.equal(canbosoNew.supplierCostVnd, 12000);
});

test('productView and provider support Vuavia supplier with deliveryType', async () => {
  const { productView } = await import('./product-view');

  const vuaviaProduct = productView({
    id: 'prod-vv-001',
    title: 'Via Facebook Ngoại Cổ',
    description: 'Sản phẩm từ đối tác Vuavia',
    categoryId: null,
    categoryName: 'Tài khoản VIA',
    salePriceVnd: 85000,
    supplierCostVnd: 50000,
    availableStock: 25,
    stockStatus: 'IN_STOCK',
    status: 'ACTIVE',
    isPublished: true,
    effectiveSellable: true,
    lastSyncedAt: '2026-11-19T10:00:00Z',
    updatedAt: '2026-11-19T10:00:00Z',
    version: 1,
    sortOrder: 0,
    marginVnd: 35000,
    marginBps: 4117,
    minimumMarginBps: 1500,
    warnings: [],
    supplier: { externalId: '101', title: 'Vuavia API v2', description: null, active: true },
    supplierId: 'vuavia',
    productType: 'account',
    deliveryType: 'AUTO',
  });

  assert.equal(vuaviaProduct.id, 'prod-vv-001');
  assert.equal(vuaviaProduct.supplierId, 'vuavia');
  assert.equal(vuaviaProduct.title, 'Via Facebook Ngoại Cổ');
  assert.equal(vuaviaProduct.availableStock, 25);
  assert.equal(vuaviaProduct.isPublished, true);
  assert.equal(vuaviaProduct.deliveryType, 'AUTO');
  assert.equal(vuaviaProduct.supplierCostVnd, 50000);
  assert.equal(vuaviaProduct.categoryName, 'Tài khoản VIA');
  const badge = renderToStaticMarkup(React.createElement(SupplierBadge, {
    supplierId: vuaviaProduct.supplierId, supplierTitle: vuaviaProduct.supplier?.title,
  }));
  assert.match(badge, /Nguồn hàng: Vuavia/);
  assert.doesNotMatch(badge, /Vuavia API v2/);
});

test('getAdminProductPublishBadge distinguishes healthy, out-of-stock, stale-warning, and disabled states', async () => {
  const { getAdminProductPublishBadge } = await import('./product-view');

  assert.deepEqual(
    getAdminProductPublishBadge({
      isPublished: true,
      isPriceConfigured: true,
      salePriceVnd: 50000,
      effectiveSellable: false,
      warnings: ['OUT_OF_STOCK', 'SUPPLIER_DATA_STALE'],
      stockStatus: 'OUT_OF_STOCK',
      supplier: { externalId: '1', title: 'S', description: null, active: true },
    }),
    {
      tone: 'warning',
      label: 'Đang bán (Hết hàng)',
      title: 'Đang hiển thị trên cửa hàng với trạng thái tạm hết hàng',
    },
  );

  assert.deepEqual(
    getAdminProductPublishBadge({
      isPublished: true,
      isPriceConfigured: true,
      salePriceVnd: 155000,
      effectiveSellable: false,
      warnings: ['SUPPLIER_DATA_STALE'],
      stockStatus: 'IN_STOCK',
      supplier: { externalId: '2', title: 'S', description: null, active: true },
    }),
    {
      tone: 'warning',
      label: 'Đang bán (Có cảnh báo)',
      title: 'Đang hiển thị trên cửa hàng nhưng có cảnh báo cần kiểm tra',
    },
  );

  assert.equal(
    getAdminProductPublishBadge({
      isPublished: false,
      isPriceConfigured: true,
      salePriceVnd: 155000,
      effectiveSellable: false,
      warnings: [],
      stockStatus: 'IN_STOCK',
      supplier: { externalId: '3', title: 'S', description: null, active: true },
    }).label,
    'Tắt bán',
  );
});
