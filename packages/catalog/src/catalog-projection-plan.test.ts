import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { egressFixture } from './egress-test-fixture.js';

test('bounded control plans preserve projection rows and every supplier gate without requiring ANALYZE', async () => {
  const fixture = await egressFixture();
  const client = await fixture.pool.connect();
  try {
    const files = [
      '0065_fail_closed_unknown_supplier_catalog.sql',
      '0066_catalog_projection_read_plan.sql',
    ];
    const views = await Promise.all(
      files.map(async (file) => {
        const sql = await readFile(
          new URL('../../../supabase/migrations/' + file, import.meta.url),
          'utf8',
        );
        return sql.slice(sql.indexOf('CREATE OR REPLACE VIEW'), sql.lastIndexOf('COMMIT;'));
      }),
    );
    await client.query(
      "INSERT INTO suppliers(id,display_name,status) VALUES('fourth','Fourth','ENABLED')",
    );
    await client.query(`INSERT INTO supplier_offers(supplier_id,external_product_id,title,
      price_amount,price_currency,stock_count,stock_status,product_type,metadata)
      SELECT id,'plan-offer','Plan',1000,'VND',1,'IN_STOCK','account','{"deliveryType":"AUTO"}'::jsonb
      FROM suppliers WHERE id IN ('canboso','vuavia','fourth')`);
    const query = 'SELECT * FROM catalog_supplier_projection ORDER BY supplier_id,id';
    for (const state of [
      'disabled',
      'enabled',
      'supplier-disabled',
      'control-disabled',
      'offer-disabled',
      'currency-unverified',
      'missing-control',
    ]) {
      await client.query('BEGIN');
      try {
        if (state !== 'disabled') {
          await client.query("UPDATE suppliers SET status='ENABLED'");
          await client.query('UPDATE canboso_purchase_control SET enabled=true');
          await client.query(`UPDATE vuavia_purchase_control SET enabled=true,currency_verified=true,
            approved_by='test:plan',approved_at=now(),verification_reference='test:plan'`);
          await client.query(
            "UPDATE supplier_offers SET enabled=true WHERE external_product_id='plan-offer'",
          );
        }
        if (state === 'supplier-disabled')
          await client.query(
            "UPDATE suppliers SET status='DISABLED' WHERE id IN ('canboso','vuavia')",
          );
        if (state === 'control-disabled') {
          await client.query('UPDATE canboso_purchase_control SET enabled=false');
          await client.query('UPDATE vuavia_purchase_control SET enabled=false');
        }
        if (state === 'offer-disabled')
          await client.query(
            "UPDATE supplier_offers SET enabled=false WHERE external_product_id='plan-offer'",
          );
        if (state === 'currency-unverified')
          await client.query(
            'UPDATE vuavia_purchase_control SET enabled=false,currency_verified=false',
          );
        if (state === 'missing-control') {
          await client.query('DELETE FROM canboso_purchase_control');
          await client.query('DELETE FROM vuavia_purchase_control');
        }
        await client.query(views[0]!);
        const before = (await client.query(query)).rows;
        const oldPlan = (
          await client.query('EXPLAIN (FORMAT JSON) SELECT * FROM catalog_supplier_projection')
        ).rows[0]!['QUERY PLAN'][0].Plan;
        await client.query(views[1]!);
        const after = (await client.query(query)).rows;
        assert.deepEqual(after, before, state);
        assert.equal(after.find((row) => row.supplier_id === 'fourth')!.supplier_active, false);
        if (state === 'enabled') {
          assert.equal(after.find((row) => row.supplier_id === 'canboso')!.supplier_active, true);
          assert.equal(after.find((row) => row.supplier_id === 'vuavia')!.supplier_active, true);
          const newPlan = (
            await client.query('EXPLAIN (FORMAT JSON) SELECT * FROM catalog_supplier_projection')
          ).rows[0]!['QUERY PLAN'][0].Plan;
          assert.ok(
            newPlan['Plan Rows'] < oldPlan['Plan Rows'] / 100,
            'singleton controls must not multiply row estimates',
          );
        }
      } finally {
        await client.query('ROLLBACK');
      }
    }
  } finally {
    client.release();
    await fixture.close();
  }
});
