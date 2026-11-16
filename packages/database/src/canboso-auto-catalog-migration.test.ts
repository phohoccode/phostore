import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isolatedTestDatabase } from './testing.js';

test('0053 adds cached CanBoSo products to the catalog once and preserves edited products', async () => {
  const db = await isolatedTestDatabase({ throughMigration: '0052_canboso_catalog_drafts.sql' });
  try {
    const existing = (
      await db.pool
        .query(`INSERT INTO supplier_offers(supplier_id,external_product_id,title,last_synced_at)
      VALUES('canboso','edited','Supplier title',now()) RETURNING id`)
    ).rows[0].id;
    const storeId = (
      await db.pool.query(
        `INSERT INTO store_products(supplier_offer_id,display_name,display_description,sale_price_vnd)
      VALUES($1,'Admin title','Admin description',5000) RETURNING id`,
        [existing],
      )
    ).rows[0].id;
    await db.pool.query('UPDATE store_products SET website_image_path=$2 WHERE id=$1', [
      storeId,
      `${storeId}/00000000-0000-4000-8000-000000000001.webp`,
    ]);
    const before = (await db.pool.query('SELECT * FROM store_products WHERE id=$1', [storeId]))
      .rows[0];
    await db.pool
      .query(`INSERT INTO supplier_offers(supplier_id,external_product_id,title,last_synced_at)
      VALUES('canboso','cached','Cached title',now()),('canboso','unobserved','No snapshot',NULL)`);
    const migration = await readFile(
      new URL('../../../supabase/migrations/0053_canboso_auto_catalog.sql', import.meta.url),
      'utf8',
    );
    await db.pool.query(migration);
    await db.pool.query(migration);
    assert.deepEqual(
      (await db.pool.query('SELECT * FROM store_products WHERE id=$1', [storeId])).rows[0],
      before,
    );
    const cached = (
      await db.pool
        .query(`SELECT s.*,o.store_product_id,o.enabled FROM store_products s JOIN supplier_offers o ON o.id=s.supplier_offer_id
      WHERE o.external_product_id='cached'`)
    ).rows;
    assert.equal(cached.length, 1);
    assert.equal(cached[0].display_name, 'Cached title');
    assert.equal(cached[0].sale_price_vnd, null);
    assert.equal(cached[0].sellable, false);
    assert.equal(cached[0].enabled, false);
    assert.equal(cached[0].id, cached[0].store_product_id);
    assert.equal(
      (
        await db.pool.query(
          "SELECT store_product_id FROM supplier_offers WHERE external_product_id='unobserved'",
        )
      ).rows[0].store_product_id,
      null,
    );
    assert.equal(
      (await db.pool.query("SELECT status FROM suppliers WHERE id='canboso'")).rows[0].status,
      'DISABLED',
    );
    assert.equal(
      (await db.pool.query('SELECT enabled FROM canboso_purchase_control')).rows[0].enabled,
      false,
    );
    assert.equal((await db.pool.query('SELECT count(*)::int n FROM orders')).rows[0].n, 0);
  } finally {
    await db.close();
  }
});
