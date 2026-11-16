import { describe, expect, it } from 'vitest';
import { SupplierError } from './supplier.errors.js';
import { SupplierRegistry } from './supplier.registry.js';
import type { RegisteredSupplierAdapter } from './supplier.types.js';

function adapter(
  id: string,
  status: 'enabled' | 'disabled' = 'enabled',
): RegisteredSupplierAdapter {
  const unsupported = async () => {
    throw new SupplierError(id, 'unsupported');
  };
  return {
    id,
    contractVersion: 1,
    status,
    capabilities: {
      pagination: false,
      stockSemantics: 'unknown',
      productTypes: [],
      fulfillment: 'unknown',
      orderLookup: 'unsupported',
      idempotency: 'unverified',
      currency: 'VND',
      retryAfter: false,
    },
    getProducts: unsupported,
    getProduct: unsupported,
    getCategories: unsupported,
    getBalance: unsupported,
  };
}

describe('SupplierRegistry', () => {
  it('selects the registered supplier without fallback', () => {
    const registry = new SupplierRegistry().register(adapter('sumistore'));
    expect(registry.require('sumistore').id).toBe('sumistore');
    expect(() => registry.require('canboso')).toThrow(/not_registered/);
  });

  it('fails closed for disabled suppliers', () => {
    const registry = new SupplierRegistry().register(adapter('canboso', 'disabled'));
    expect(() => registry.require('canboso')).toThrow(/disabled/);
  });

  it('rejects duplicate registrations', () => {
    const registry = new SupplierRegistry().register(adapter('sumistore'));
    expect(() => registry.register(adapter('sumistore'))).toThrow(/ALREADY_REGISTERED/);
  });

  it('resolves capabilities without inventing unsupported operations', async () => {
    const {getProduct: _getProduct, ...minimal} = adapter('other');
    const registry = new SupplierRegistry().register(minimal);
    expect(() => registry.catalog('other').product('same-id')).toThrow(/not_supported/);
    expect(() => registry.purchaseProvider('other')).toThrow(/not_supported/);
    expect(() => registry.purchaseProvider('missing')).toThrow(/not_registered/);
    await expect(registry.orderHistory('other')).rejects.toThrow(/not_supported/);
  });
});
