import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupplierApproval, SupplierSalesControlDto } from '@sumistore/contracts';
import {
  SupplierSalesControl,
  type SupplierSalesControlAdapter,
} from './supplier-sales-control.js';

function adapter(supplierId: string): SupplierSalesControlAdapter {
  const dto: SupplierSalesControlDto = {
    supplierId,
    enabled: false,
    runtimePurchaseEnabled: false,
    supplierStatus: 'DISABLED',
    purchaseControlEnabled: false,
    eligibleOfferCount: 0,
    enabledOfferCount: 0,
    publishedEligibleCount: 0,
    checkedAt: new Date().toISOString(),
    blockers: [],
  };
  return {
    status: async () => dto,
    enable: async () => ({ ...dto, enabled: true }),
    disable: async () => dto,
  };
}

test('constructor accepts a fourth source and preserves adapter context, actor and approval', async () => {
  const calls: unknown[] = [];
  class FourthSalesControl {
    readonly requiresOwnerApproval = true;
    private readonly delegate = adapter('fourth');
    async status() {
      calls.push(['status']);
      return this.delegate.status();
    }
    async enable(actor: string, approval?: SupplierApproval) {
      calls.push(['enable', actor, approval]);
      return this.delegate.enable(actor, approval);
    }
    async disable(actor: string) {
      calls.push(['disable', actor]);
      return this.delegate.disable(actor);
    }
  }
  const control = new SupplierSalesControl([
    ['sumistore', adapter('sumistore')],
    ['canboso', adapter('canboso')],
    ['vuavia', adapter('vuavia')],
    ['fourth', new FourthSalesControl()],
  ]);
  const approval = { ticket: 'fourth-specific-approval', nested: { verified: true } };
  assert.equal(control.supports('fourth'), true);
  assert.equal(control.requiresOwnerApproval('fourth'), true);
  assert.equal(control.requiresOwnerApproval('sumistore'), false);
  assert.equal((await control.status('fourth')).supplierId, 'fourth');
  assert.equal((await control.enable('fourth', 'owner:test', approval)).enabled, true);
  assert.equal((await control.disable('fourth', 'admin:test')).enabled, false);
  assert.deepEqual(calls, [
    ['status'],
    ['enable', 'owner:test', approval],
    ['disable', 'admin:test'],
  ]);
  assert.equal((calls[1] as unknown[])[2], approval);
});

test('empty registry has no implicit adapters and unregistered actions fail closed', async () => {
  const control = new SupplierSalesControl();
  for (const id of ['sumistore', 'canboso', 'vuavia', 'fourth']) {
    assert.equal(control.supports(id), false);
    assert.equal(control.requiresOwnerApproval(id), false);
    await assert.rejects(control.status(id), /SUPPLIER_SALES_CONTROL_UNAVAILABLE/);
    await assert.rejects(control.enable(id, 'owner:test'), /SUPPLIER_SALES_CONTROL_UNAVAILABLE/);
    await assert.rejects(control.disable(id, 'owner:test'), /SUPPLIER_SALES_CONTROL_UNAVAILABLE/);
  }
  control.register('fourth', adapter('fourth'));
  assert.equal((await control.status('fourth')).supplierId, 'fourth');
  await assert.rejects(control.status('unknown'), /SUPPLIER_SALES_CONTROL_UNAVAILABLE/);
});

test('registration rejects invalid IDs and duplicates through both entry points', () => {
  const fourth = adapter('fourth');
  for (const id of ['', 'x', 'Fourth', '../fourth', 'fourth source', 'a'.repeat(65)]) {
    assert.throws(() => new SupplierSalesControl([[id, fourth]]), /INVALID_SUPPLIER_ID/);
    assert.throws(() => new SupplierSalesControl().register(id, fourth), /INVALID_SUPPLIER_ID/);
  }
  const control = new SupplierSalesControl([['fourth', fourth]]);
  assert.throws(
    () => control.register('fourth', adapter('replacement')),
    /SUPPLIER_SALES_CONTROL_ALREADY_REGISTERED/,
  );
  assert.throws(
    () =>
      new SupplierSalesControl([
        ['fourth', fourth],
        ['fourth', fourth],
      ]),
    /SUPPLIER_SALES_CONTROL_ALREADY_REGISTERED/,
  );
});

test('adapter errors propagate without retry or fallback', async () => {
  const calls: string[] = [];
  const error = new Error('FOURTH_APPROVAL_REQUIRED');
  const control = new SupplierSalesControl([
    ['sumistore', adapter('sumistore')],
    [
      'fourth',
      {
        status: async () => {
          calls.push('status');
          throw error;
        },
        enable: async () => {
          calls.push('enable');
          throw error;
        },
        disable: async () => {
          calls.push('disable');
          throw error;
        },
      },
    ],
  ]);
  await assert.rejects(control.status('fourth'), (e) => e === error);
  await assert.rejects(control.enable('fourth', 'owner:test'), (e) => e === error);
  await assert.rejects(control.disable('fourth', 'owner:test'), (e) => e === error);
  assert.deepEqual(calls, ['status', 'enable', 'disable']);
});
