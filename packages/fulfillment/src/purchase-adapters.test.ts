import test from 'node:test';
import assert from 'node:assert/strict';
import { SupplierPurchaseAdapters, standardPurchaseFingerprint } from './purchase-adapters.js';
import { FulfillmentError } from './read.js';

test('fourth supplier capability is injected without changing fulfillment core', () => {
  const adapter = {
    evidenceReference: 'REQUIRED' as const,
    assertEligible: async () => {},
    inputFields: () => ({}),
    fingerprint: standardPurchaseFingerprint,
  };
  const registry = new SupplierPurchaseAdapters().register('acme', adapter);
  assert.equal(registry.require('acme'), adapter);
  assert.throws(
    () => registry.require('missing'),
    (error: unknown) =>
      error instanceof FulfillmentError &&
      error.code === 'SUPPLIER_FULFILLMENT_CAPABILITY_UNAVAILABLE',
  );
});

test('supplier capability registry rejects duplicate and malformed identifiers', () => {
  const adapter = {
    evidenceReference: 'REQUIRED' as const,
    assertEligible: async () => {},
    inputFields: () => ({}),
    fingerprint: standardPurchaseFingerprint,
  };
  const registry = new SupplierPurchaseAdapters().register('acme', adapter);
  assert.throws(() => registry.register('acme', adapter), /SUPPLIER_PURCHASE_ADAPTER_DUPLICATE/);
  assert.throws(() => registry.register('bad supplier', adapter), /INVALID_SUPPLIER_ID/);
});
