import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SupplierError,
  SupplierRegistry,
  SUPPLIER_CONTRACT_VERSION,
  type RegisteredSupplierAdapter,
} from '@sumistore/sumistore';
import { PaymentError } from './payment-shared.js';
import { createSupplierFundingPreflight } from './supplier-funding.js';

function adapter(id: string, balance: number | (() => Promise<number>)): RegisteredSupplierAdapter {
  return {
    contractVersion: SUPPLIER_CONTRACT_VERSION,
    id,
    status: 'enabled',
    capabilities: {
      pagination: false,
      stockSemantics: 'quantity',
      productTypes: ['account'],
      fulfillment: 'immediate',
      orderLookup: 'unknown',
      idempotency: 'unsupported',
      currency: 'VND',
      operationalCurrency: 'VND',
      retryAfter: false,
    },
    getProducts: async () => ({ products: [], page: 1, limit: 1, total: 0 }),
    getBalance: async () => (typeof balance === 'function' ? balance() : balance),
  };
}

function registry(...adapters: RegisteredSupplierAdapter[]) {
  const value = new SupplierRegistry();
  for (const item of adapters) value.register(item);
  return value;
}

test('groups quantities by supplier before comparing funding', async () => {
  const check = createSupplierFundingPreflight(registry(adapter('sumistore', 300)), {
    log: () => {},
  });
  await check([
    { supplierId: 'sumistore', costVnd: 100, quantity: 1 },
    { supplierId: 'sumistore', costVnd: 100, quantity: 2 },
  ]);
});

test('insufficient funding is a safe machine-readable payment error', async () => {
  const check = createSupplierFundingPreflight(registry(adapter('sumistore', 99)), {
    log: () => {},
  });
  await assert.rejects(
    check([{ supplierId: 'sumistore', costVnd: 100, quantity: 1 }]),
    (error: unknown) =>
      error instanceof PaymentError &&
      error.code === 'SUPPLIER_BALANCE_INSUFFICIENT' &&
      error.statusCode === 409,
  );
});

test('one supplier shortage blocks a multi-supplier cart', async () => {
  const check = createSupplierFundingPreflight(
    registry(adapter('sumistore', 1000), adapter('canboso', 10)),
    { log: () => {} },
  );
  await assert.rejects(
    check([
      { supplierId: 'sumistore', costVnd: 500, quantity: 1 },
      { supplierId: 'canboso', costVnd: 11, quantity: 1 },
    ]),
    (error: unknown) =>
      error instanceof PaymentError && error.code === 'SUPPLIER_BALANCE_INSUFFICIENT',
  );
});

test('supplier auth or schema failures remain balance unavailable', async () => {
  const check = createSupplierFundingPreflight(
    registry(
      adapter('canboso', async () => {
        throw new SupplierError('canboso', 'authentication');
      }),
    ),
    { log: () => {} },
  );
  await assert.rejects(
    check([{ supplierId: 'canboso', costVnd: 1, quantity: 1 }]),
    (error: unknown) =>
      error instanceof PaymentError && error.code === 'SUPPLIER_BALANCE_UNAVAILABLE',
  );
});

test('timeout fails closed without exposing supplier data', async () => {
  const check = createSupplierFundingPreflight(
    registry(adapter('sumistore', () => new Promise<number>(() => {}))),
    { timeoutMs: 5, log: () => {} },
  );
  await assert.rejects(
    check([{ supplierId: 'sumistore', costVnd: 1, quantity: 1 }]),
    (error: unknown) =>
      error instanceof PaymentError && error.code === 'SUPPLIER_BALANCE_UNAVAILABLE',
  );
});
