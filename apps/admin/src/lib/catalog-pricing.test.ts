import assert from 'node:assert/strict';
import test from 'node:test';
import { getCatalogPricingState, validateCatalogPriceInput } from './catalog-pricing';

test('catalog pricing derives profit and loss state consistently', () => {
    const state = getCatalogPricingState({ salePriceVnd: 120, supplierCostVnd: 100 });
    assert.equal(state.profit, 20);
    assert.equal(state.marginPercent, '16.7');
    assert.equal(state.isLossMaking, false);
  });

test('catalog pricing requires a price for active products', () => {
  assert.match(
    validateCatalogPriceInput({ price: null, title: 'A', status: 'ACTIVE' }) ?? '',
    /bắt buộc/,
  );
});
