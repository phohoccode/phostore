import test from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from './testing.js';
import { readFile } from 'node:fs/promises';

test('0048 creates explicit supplier namespace and idempotent SumiStore backfill', async () => {
  const db = await isolatedTestDatabase({ throughMigration: '0048_supplier_abstraction.sql' });
  try {
    const first = await db.pool.query("SELECT id,status FROM suppliers WHERE id='sumistore'");
    assert.deepEqual(first.rows[0], { id: 'sumistore', status: 'ENABLED' });
    await db.pool.query(
      "INSERT INTO suppliers(id,display_name,status) VALUES('canboso','CanBoSo','DISABLED')",
    );
    const a = await db.pool.query(
      "INSERT INTO supplier_offers(supplier_id,external_product_id) VALUES('sumistore','same-id') RETURNING id",
    );
    const b = await db.pool.query(
      "INSERT INTO supplier_offers(supplier_id,external_product_id) VALUES('canboso','same-id') RETURNING id",
    );
    assert.notEqual(a.rows[0]?.id, b.rows[0]?.id);
    await assert.rejects(
      db.pool.query(
        "INSERT INTO supplier_offers(supplier_id,external_product_id) VALUES('sumistore','same-id')",
      ),
    );
    await db.pool.query(
      "INSERT INTO supplier_offers(supplier_id,external_product_id) VALUES('sumistore','idempotent') ON CONFLICT (supplier_id,external_product_id) DO NOTHING",
    );
    await db.pool.query(
      "INSERT INTO supplier_offers(supplier_id,external_product_id) VALUES('sumistore','idempotent') ON CONFLICT (supplier_id,external_product_id) DO NOTHING",
    );
    assert.equal(
      (
        await db.pool.query(
          "SELECT count(*)::int AS n FROM supplier_offers WHERE external_product_id='idempotent'",
        )
      ).rows[0]!.n,
      1,
    );
  } finally {
    await db.close();
  }
});

test('0048 preserves legacy snapshots, backfills offers/operations and keeps future sync and binding immutable', async () => {
  const db = await isolatedTestDatabase({ throughMigration: '0047_checkout_hold_recovery.sql' });
  try {
    const customer = (await db.pool.query('INSERT INTO customers DEFAULT VALUES RETURNING id')).rows[0]!.id;
    const product = (await db.pool.query("INSERT INTO supplier_products(supplier_product_id,name,cost_price_vnd,stock_qty,stock_status,supplier_active) VALUES('legacy-sku','Source',1000,4,'IN_STOCK',true) RETURNING id")).rows[0]!.id;
    const store = (await db.pool.query("INSERT INTO store_products(supplier_product_id,display_name,sale_price_vnd,usage_instructions) VALUES($1,'Override',2500,'legacy instructions') RETURNING id", [product])).rows[0]!.id;
    const order = (await db.pool.query("INSERT INTO orders(public_code,customer_id,store_product_id,quantity,sale_price_snapshot_vnd,cost_price_snapshot_vnd,supplier_product_snapshot) VALUES('SSLEGACY48',$1,$2,1,2500,1000,'legacy-sku') RETURNING id", [customer, store])).rows[0]!.id;
    await db.pool.query("INSERT INTO supplier_purchases(order_id,supplier_product_id,partner_ref,quantity) VALUES($1,'legacy-sku','legacy-ref',1)", [order]);
    const before = (await db.pool.query('SELECT public_code,sale_price_snapshot_vnd,cost_price_snapshot_vnd,quantity,supplier_product_snapshot FROM orders WHERE id=$1', [order])).rows[0];
    const sql = await readFile(new URL('../../../supabase/migrations/0048_supplier_abstraction.sql', import.meta.url), 'utf8');
    await db.pool.query(sql);
    assert.deepEqual((await db.pool.query('SELECT public_code,sale_price_snapshot_vnd,cost_price_snapshot_vnd,quantity,supplier_product_snapshot FROM orders WHERE id=$1',[order])).rows[0],before);
    const binding = (await db.pool.query('SELECT supplier_id,supplier_offer_id FROM orders WHERE id=$1',[order])).rows[0]!;
    assert.equal(binding.supplier_id,'sumistore');
    assert.ok(binding.supplier_offer_id);
    assert.deepEqual((await db.pool.query('SELECT supplier_id,operation_key FROM supplier_purchases WHERE order_id=$1',[order])).rows[0],{supplier_id:'sumistore',operation_key:`purchase:${order}`});

    // Replaying only the data backfill is idempotent; DDL is ledger-controlled once.
    const start=sql.indexOf('INSERT INTO supplier_offers('), end=sql.indexOf('ALTER TABLE supplier_purchases');
    await db.pool.query(sql.slice(start,end));
    assert.equal((await db.pool.query("SELECT count(*)::int n FROM supplier_offers WHERE external_product_id='legacy-sku'")).rows[0]!.n,1);
    await db.pool.query("UPDATE supplier_products SET name='Renamed',cost_price_vnd=1200,supplier_active=false WHERE id=$1",[product]);
    assert.equal((await db.pool.query('SELECT enabled FROM supplier_offers WHERE id=$1',[binding.supplier_offer_id])).rows[0]!.enabled,false);
    assert.deepEqual((await db.pool.query('SELECT display_name,sale_price_vnd,usage_instructions FROM store_products WHERE id=$1',[store])).rows[0],{display_name:'Override',sale_price_vnd:'2500',usage_instructions:'legacy instructions'});
    const fresh=(await db.pool.query("INSERT INTO supplier_products(supplier_product_id,name) VALUES('new-sku','New') RETURNING id")).rows[0]!.id;
    const freshStore=(await db.pool.query("INSERT INTO store_products(supplier_product_id,display_name) VALUES($1,'New') RETURNING id",[fresh])).rows[0]!.id;
    assert.equal((await db.pool.query("SELECT store_product_id FROM supplier_offers WHERE external_product_id='new-sku'")).rows[0]!.store_product_id,freshStore);
    await db.pool.query("INSERT INTO suppliers(id,display_name) VALUES('other','Other')");
    await assert.rejects(db.pool.query("UPDATE orders SET supplier_id='other' WHERE id=$1",[order]), /ORDER_SUPPLIER_IMMUTABLE/);
    await assert.rejects(db.pool.query("UPDATE supplier_purchases SET supplier_id='other' WHERE order_id=$1",[order]), /SUPPLIER_BINDING_IMMUTABLE/);
    await assert.rejects(db.pool.query("UPDATE supplier_purchases SET operation_key='changed' WHERE order_id=$1",[order]), /SUPPLIER_BINDING_IMMUTABLE/);
    await assert.rejects(db.pool.query("UPDATE supplier_offers SET supplier_id='other' WHERE id=$1",[binding.supplier_offer_id]), /SUPPLIER_OFFER_IDENTITY_IMMUTABLE/);
    assert.ok((await db.pool.query("SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass('suppliers')")).rows[0]!.relrowsecurity);
    assert.ok((await db.pool.query("SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass('supplier_offers')")).rows[0]!.relrowsecurity);
  } finally { await db.close(); }
});
