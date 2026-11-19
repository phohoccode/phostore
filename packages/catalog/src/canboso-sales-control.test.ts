import test from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from '@sumistore/database';
import { CanbosoSalesControl } from './canboso-sales-control.js';
import { SupplierSalesControl } from './supplier-sales-control.js';

test('supplier sales control accepts a registered adapter without route changes', async () => {
  const dto = {
    supplierId: 'other',
    enabled: false,
    runtimePurchaseEnabled: false,
    supplierStatus: 'DISABLED' as const,
    purchaseControlEnabled: false,
    eligibleOfferCount: 0,
    enabledOfferCount: 0,
    publishedEligibleCount: 0,
    checkedAt: new Date().toISOString(),
    blockers: ['DISABLED'],
  };
  const fake = {
    status: async () => dto,
    enable: async () => dto,
    disable: async () => dto,
  };
  const control = new SupplierSalesControl({} as any, fake as any, false);
  control.register('other', fake);
  assert.equal(control.supports('other'), true);
  assert.deepEqual(await control.status('other'), dto);
  await assert.rejects(
    Promise.resolve().then(() => control.register('other', fake)),
    /SUPPLIER_SALES_CONTROL_ALREADY_REGISTERED/,
  );
});

test('CanBoSo sales action validates live readiness and activates eligible offers atomically', async () => {
  const db = await isolatedTestDatabase();
  const calls: string[] = [];
  const read = {
    isConfigured: true,
    refresh: async (endpoint: string) => {
      calls.push(endpoint);
      return endpoint === 'balance'
        ? { data: { money: { currency: 'VND', amount: '100000' } } }
        : { data: { items: [], total: 0, page: 1, limit: 50 } };
    },
  } as any;
  try {
    const offer = (
      await db.pool.query(
        `INSERT INTO supplier_offers(supplier_id,external_product_id,enabled,title,product_type,
          price_amount,price_currency,stock_count,stock_status,metadata,last_synced_at)
         VALUES('canboso','ready-offer',false,'Ready','account',10000,'VND',3,'IN_STOCK','{}',now())
         RETURNING id`,
      )
    ).rows[0]!.id;
    await db.pool.query(
      "INSERT INTO store_products(supplier_offer_id,display_name,sale_price_vnd,sellable) VALUES($1,'Ready',15000,true)",
      [offer],
    );
    const control = new CanbosoSalesControl(db.pool, read, true);
    const enabled = await control.enable('owner:test');
    assert.equal(enabled.enabled, true);
    assert.equal(enabled.enabledOfferCount, 1);
    assert.deepEqual(calls.sort(), ['balance', 'products']);
    assert.equal(
      (await db.pool.query("SELECT status FROM suppliers WHERE id='canboso'")).rows[0]!.status,
      'ENABLED',
    );
    assert.equal(
      (await db.pool.query('SELECT enabled FROM canboso_purchase_control')).rows[0]!.enabled,
      true,
    );
    assert.equal(
      (await db.pool.query('SELECT enabled FROM supplier_offers WHERE id=$1', [offer])).rows[0]!
        .enabled,
      true,
    );
    const disabled = await control.disable('owner:test');
    assert.equal(disabled.enabled, false);
    assert.equal(
      (await db.pool.query('SELECT enabled FROM supplier_offers WHERE id=$1', [offer])).rows[0]!
        .enabled,
      false,
    );
  } finally {
    await db.close();
  }
});

test('CanBoSo sales action fails closed when runtime purchase is disabled', async () => {
  const db = await isolatedTestDatabase();
  const read = { isConfigured: true, refresh: async () => ({ data: null }) } as any;
  try {
    const control = new CanbosoSalesControl(db.pool, read, false);
    await assert.rejects(control.enable('owner:test'), /CANBOSO_PURCHASE_RUNTIME_DISABLED/);
  } finally {
    await db.close();
  }
});

test('supplier sales switch disables and restores SumiStore without resurrecting stale products', async () => {
  const db = await isolatedTestDatabase();
  try {
    const product = (
      await db.pool.query(
        `INSERT INTO supplier_products(supplier_product_id,supplier,name,cost_price_vnd,stock_qty,stock_status,supplier_active)
         VALUES('sum-switch','SUMISTORE','Switch',1000,2,'IN_STOCK',true) RETURNING id`,
      )
    ).rows[0]!.id;
    await db.pool.query(
      "INSERT INTO store_products(supplier_product_id,display_name,sale_price_vnd,sellable) VALUES($1,'Switch',2000,true)",
      [product],
    );
    const sales = new SupplierSalesControl(
      db.pool,
      new CanbosoSalesControl(db.pool, {} as any, true),
      true,
      async () => 100000,
    );
    const disabled = await sales.disable('sumistore', 'owner:test');
    assert.equal(disabled.enabled, false);
    assert.equal(
      (await db.pool.query("SELECT status FROM suppliers WHERE id='sumistore'")).rows[0]!.status,
      'DISABLED',
    );
    const enabled = await sales.enable('sumistore', 'owner:test');
    assert.equal(enabled.enabled, true);
    assert.equal(
      (await db.pool.query("SELECT status FROM suppliers WHERE id='sumistore'")).rows[0]!.status,
      'ENABLED',
    );
  } finally {
    await db.close();
  }
});
