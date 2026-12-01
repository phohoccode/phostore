import test from 'node:test';
import assert from 'node:assert/strict';
import { egressFixture } from './egress-test-fixture.js';
import { catalogProductSelect } from './catalog-product-query.js';
import { catalogProductDto } from './catalog-product-model.js';

test('SQL summary matches DTO policy for money, margin, freshness, approval, preflight and every scope', async () => {
  const fixture = await egressFixture();
  try {
    await fixture.pool.query(`INSERT INTO categories(supplier_category_id,name)
      VALUES('stats-fixture','Stats fixture')`);
    await fixture.pool.query(`UPDATE supplier_products SET
      cost_price_vnd=CASE WHEN split_part(supplier_product_id,'-',2)::int%4=0 THEN 9007199254740990 ELSE cost_price_vnd END,
      category_id=(SELECT id FROM categories WHERE supplier_category_id='stats-fixture'),
      synced_at=CASE WHEN split_part(supplier_product_id,'-',2)::int%5=0 THEN now()+interval '10 seconds' ELSE synced_at END,
      availability_checked_at=CASE WHEN split_part(supplier_product_id,'-',2)::int%3=0 THEN now()+interval '1 minute' ELSE now()-interval '1 day' END,
      availability_status=CASE WHEN split_part(supplier_product_id,'-',2)::int%3=0 THEN 'OUT_OF_STOCK' ELSE 'AVAILABLE' END`);
    await fixture.pool.query(`UPDATE store_products SET
      sale_price_vnd=CASE WHEN sort_order=0 THEN 9007199254740991 ELSE sale_price_vnd END,
      reviewed_cost_price_vnd=CASE WHEN sort_order=1 THEN 0 ELSE reviewed_cost_price_vnd END,
      margin_floor_bps=CASE WHEN sort_order=2 THEN 0 WHEN sort_order=3 THEN 10000 ELSE 1000 END`);
    for (const supplier of ['canboso', 'vuavia']) {
      await fixture.pool.query(
        `INSERT INTO supplier_offers(supplier_id,external_product_id,title,
        product_type,price_amount,price_currency,stock_count,stock_status,metadata,last_synced_at)
        VALUES($1,'stats-native','Native stats','account',1000,'VND',10,'IN_STOCK',
          '{"deliveryType":"AUTO","categoryId":"1"}',now()-interval '90 seconds')`,
        [supplier],
      );
      await fixture.pool.query(
        `INSERT INTO store_products(supplier_offer_id,display_name,sale_price_vnd,sellable,overrides_updated_at)
        SELECT id,title,2000,true,now() FROM supplier_offers WHERE supplier_id=$1 AND external_product_id='stats-native'`,
        [supplier],
      );
    }
    await fixture.pool.query(
      `UPDATE suppliers SET status='ENABLED' WHERE id IN ('canboso','vuavia')`,
    );
    await fixture.pool.query('UPDATE canboso_purchase_control SET enabled=true');
    await fixture.pool
      .query(`UPDATE vuavia_purchase_control SET enabled=true,currency_verified=true,
      approved_by='test:stats',approved_at=now(),verification_reference='test:stats'`);
    await fixture.pool.query(
      `UPDATE supplier_offers SET enabled=true WHERE external_product_id='stats-native'`,
    );
    await fixture.pool.query(`INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
      SELECT 'STORE_PRODUCT_UPDATED','store_product',id,'{"fields":["title"]}' FROM store_products WHERE supplier_offer_id IS NOT NULL`);

    const all = (await fixture.pool.query(catalogProductSelect)).rows.map((row) =>
      catalogProductDto(row, fixture.policy),
    );
    for (const supplierId of [undefined, 'sumistore', 'canboso', 'vuavia']) {
      for (const search of ['', 'Fixture 00', 'Native', 'no-matches']) {
        const rows = all.filter(
          (row) =>
            (!supplierId || row.supplierId === supplierId) &&
            (!search || row.title.toLowerCase().includes(search.toLowerCase())),
        );
        assert.deepEqual(
          await fixture.admin.stats({ supplierId, search }),
          {
            total: rows.length,
            active: rows.filter((row) => row.isPublished && row.supplier.active).length,
            disabled: rows.filter((row) => row.status === 'DISABLED').length,
            inStock: rows.filter((row) => row.stockStatus === 'IN_STOCK').length,
            outOfStock: rows.filter((row) => row.stockStatus === 'OUT_OF_STOCK').length,
            unpriced: rows.filter((row) => row.salePriceVnd === null || row.salePriceVnd === 0)
              .length,
            attention: rows.filter(
              (row) =>
                row.warnings.length > 0 ||
                (row.salePriceVnd !== null &&
                  row.supplierCostVnd !== null &&
                  row.salePriceVnd <= row.supplierCostVnd),
            ).length,
          },
          JSON.stringify({ supplierId, search }),
        );
      }
    }
    const categoryId = (
      await fixture.pool.query(
        "SELECT id FROM categories WHERE supplier_category_id='stats-fixture'",
      )
    ).rows[0]!.id;
    assert.equal((await fixture.admin.stats({ categoryId })).total, 250);
    await assert.rejects(
      fixture.admin.stats({ supplierId: 'not-registered' }),
      /INVALID_SUPPLIER_ID/,
    );
  } finally {
    await fixture.close();
  }
});

test('SQL summary still rejects unsafe VND values instead of returning plausible counts', async () => {
  const fixture = await egressFixture();
  try {
    for (const column of ['sale_price_vnd', 'reviewed_cost_price_vnd'] as const) {
      await fixture.pool.query(
        `UPDATE store_products SET ${column}=9007199254740992 WHERE id=(SELECT id FROM store_products LIMIT 1)`,
      );
      await assert.rejects(fixture.admin.stats(), /MONEY_OUT_OF_RANGE/);
      await fixture.pool.query(
        `UPDATE store_products SET ${column}=2000 WHERE ${column}=9007199254740992`,
      );
    }
    await fixture.pool.query(
      'UPDATE supplier_products SET cost_price_vnd=9007199254740992 WHERE id=(SELECT id FROM supplier_products LIMIT 1)',
    );
    await assert.rejects(fixture.admin.stats(), /MONEY_OUT_OF_RANGE/);
  } finally {
    await fixture.close();
  }
});
