import assert from 'node:assert/strict';
import test from 'node:test';
import { supplierDisplayName } from './supplier-display';

test('supplier display keeps known labels and identifies registry sources without SumiStore fallback', () => {
  assert.equal(supplierDisplayName('sumistore'), 'SumiStore');
  assert.equal(supplierDisplayName('canboso'), 'CanBoSo');
  assert.equal(supplierDisplayName('vuavia'), 'Vuavia');
  assert.equal(supplierDisplayName('fourth_source'), 'Nguồn hàng (fourth_source)');
  assert.equal(supplierDisplayName('constructor'), 'Nguồn hàng (constructor)');
  assert.equal(supplierDisplayName(null), 'Nguồn hàng');
});
