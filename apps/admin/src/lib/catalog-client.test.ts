import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatVnd,
  getAvailabilityMeta,
  fetchCatalogHome,
  fetchCatalogCategories,
  fetchCatalogProducts,
  fetchCatalogProductDetail,
  CatalogClientError,
  catalogQueryKey,
} from './catalog-client';

test('catalog keys distinguish literal searches and normalize equivalent requests', () => {
  assert.notEqual(catalogQueryKey(), catalogQueryKey({ q: 'ALL' }));
  assert.notEqual(catalogQueryKey({ q: 'a|b' }), catalogQueryKey({ q: 'a', category: 'b' }));
  assert.equal(catalogQueryKey(), catalogQueryKey({ q: ' ', sort: 'newest', page: 1, limit: 24 }));
  assert.equal(catalogQueryKey({ q: ' title ' }), catalogQueryKey({ q: 'title' }));
  assert.notEqual(catalogQueryKey({ page: 1 }), catalogQueryKey({ page: 2 }));
});

test('forced catalog refresh bypasses HTTP cache and propagates cancellation', async () => {
  const originalFetch = global.fetch;
  const controller = new AbortController();
  let requestOptions: RequestInit | undefined;
  global.fetch = async (_input, init) => {
    requestOptions = init;
    return new Response(JSON.stringify({ data: { items: [], total: 0 } }), { status: 200 });
  };
  try {
    await fetchCatalogProducts({}, controller.signal, true);
    assert.equal(requestOptions?.cache, 'no-store');
    assert.equal(requestOptions?.signal, controller.signal);
  } finally {
    global.fetch = originalFetch;
  }
});

test('formatVnd formats integer VND amounts accurately without decimals', () => {
  const zero = formatVnd(0);
  assert.ok(zero.includes('0'));
  assert.ok(zero.includes('₫') || zero.includes('VND'));

  const price = formatVnd(299000);
  assert.ok(price.includes('299'));
  assert.ok(!price.includes(',00') && !price.endsWith('.00'));
});

test('getAvailabilityMeta accurately classifies stock statuses and styling', () => {
  const available = getAvailabilityMeta('AVAILABLE');
  assert.equal(available.label, 'Còn hàng');
  assert.equal(available.inStock, true);
  assert.ok(available.badgeClass.includes('emerald'));

  const outOfStock = getAvailabilityMeta('OUT_OF_STOCK');
  assert.equal(outOfStock.label, 'Tạm hết hàng');
  assert.equal(outOfStock.inStock, false);
  assert.ok(outOfStock.badgeClass.includes('slate'));

  const unknown = getAvailabilityMeta('UNKNOWN');
  assert.equal(unknown.label, 'Kiểm tra khi đặt');
  assert.equal(unknown.inStock, false);
  assert.ok(unknown.badgeClass.includes('amber'));
});

test('fetchCatalogProducts constructs valid query string parameters', async () => {
  const originalFetch = global.fetch;
  let requestedUrl = '';

  global.fetch = async (input: RequestInfo | URL) => {
    requestedUrl = String(input);
    return new Response(
      JSON.stringify({
        data: {
          items: [
            {
              id: '00000000-0000-4000-8000-000000000001',
              slug: 'product-00000000-0000-4000-8000-000000000001',
              title: 'JetBrains All Products Pack 1 Năm',
              shortDescription: 'Bản quyền phần mềm chính hãng',
              description: 'Chi tiết sản phẩm',
              category: {
                id: 'cat-1',
                slug: 'category-dev-tools',
                name: 'Developer Tools',
              },
              priceVnd: 499000,
              currency: 'VND',
              availability: 'AVAILABLE',
              stockFreshness: 'FRESH',
              lastSyncedAt: '2026-11-14T00:00:00.000Z',
            },
          ],
          page: 1,
          limit: 12,
          total: 1,
          hasNext: false,
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    const page = await fetchCatalogProducts({
      q: 'JetBrains',
      category: 'category-dev-tools',
      availability: 'AVAILABLE',
      sort: 'price_asc',
      page: 1,
      limit: 12,
    });

    assert.ok(requestedUrl.includes('/api/catalog/products?'));
    assert.ok(requestedUrl.includes('q=JetBrains'));
    assert.ok(requestedUrl.includes('category=category-dev-tools'));
    assert.ok(requestedUrl.includes('availability=AVAILABLE'));
    assert.ok(requestedUrl.includes('sort=price_asc'));
    assert.equal(page.items.length, 1);
    assert.equal(page.items[0].priceVnd, 499000);
  } finally {
    global.fetch = originalFetch;
  }
});

test('fetchCatalogProductDetail handles 404 response with CatalogClientError', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => {
    return new Response(
      JSON.stringify({
        error: { code: 'CATALOG_PRODUCT_NOT_FOUND' },
      }),
      { status: 404, headers: { 'Content-Type': 'application/json' } },
    );
  };

  try {
    await assert.rejects(
      async () => {
        await fetchCatalogProductDetail('product-non-existent');
      },
      (err: unknown) => {
        return (
          err instanceof CatalogClientError &&
          err.code === 'CATALOG_PRODUCT_NOT_FOUND' &&
          err.statusCode === 404
        );
      },
    );
  } finally {
    global.fetch = originalFetch;
  }
});
