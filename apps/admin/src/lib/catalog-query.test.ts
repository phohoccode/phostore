import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCatalogQuery, serializeCatalogQuery } from './catalog-query';

test('catalog query round-trips supported filters and pagination', () => {
  const state = parseCatalogQuery(
    '?supplier=canboso&search=slot&category=ignored&status=UNPRICED&sort=price_desc&page=3&limit=50',
  );
  assert.deepEqual(state, {
    supplier: 'canboso',
    search: 'slot',
    category: 'ALL',
    status: 'UNPRICED',
    sort: 'price_desc',
    page: 3,
    limit: 50,
  });
  assert.equal(
    serializeCatalogQuery(state),
    'supplier=canboso&search=slot&status=UNPRICED&sort=price_desc&page=3&limit=50',
  );
});

test('catalog query rejects invalid values and keeps supplier changes category-safe', () => {
  const state = parseCatalogQuery(
    '?supplier=bogus&status=NOPE&sort=wrong&page=0&limit=999&category=cat-1',
  );
  assert.equal(state.supplier, 'ALL');
  assert.equal(state.status, 'ALL');
  assert.equal(state.sort, 'default');
  assert.equal(state.page, 1);
  assert.equal(state.limit, 25);
  assert.equal(state.category, 'cat-1');
});

test('catalog query parses vuavia supplier filter correctly', () => {
  const state = parseCatalogQuery('?supplier=vuavia&search=via&status=ACTIVE&page=2');
  assert.equal(state.supplier, 'vuavia');
  assert.equal(state.search, 'via');
  assert.equal(state.category, 'ALL');
  assert.equal(state.status, 'ACTIVE');
  assert.equal(state.page, 2);
  assert.equal(
    serializeCatalogQuery(state),
    'supplier=vuavia&search=via&status=ACTIVE&page=2',
  );
});
