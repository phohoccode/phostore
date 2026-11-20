import { isolatedTestDatabase } from '@sumistore/database';
import { SupplierRegistry, createVuaviaSupplierAdapter } from '@sumistore/sumistore';
import { CatalogAdminRead } from './catalog-admin-read.js';
import { CatalogOperationsRead } from './catalog-operations-read.js';
import { CatalogSupplierRegistry } from './catalog-supplier-registry.js';
import { CanbosoReadService } from './canboso-read.js';
import { VuaviaReadService } from './vuavia-read.js';

/** Local test/benchmark only. Not exported by the package or imported by runtime. */
export async function egressFixture() {
  const db = await isolatedTestDatabase();
  try {
    await db.pool.query(`INSERT INTO supplier_products(supplier_product_id,name,description,
      cost_price_vnd,stock_qty,stock_status,supplier_active,synced_at)
      SELECT 'egress-'||g,'Fixture '||lpad(g::text,4,'0'),repeat('source detail ',200),
        CASE WHEN g%11=0 THEN NULL ELSE 1000 END,
        CASE WHEN g%7=0 THEN 0 ELSE 10 END,
        CASE WHEN g%7=0 THEN 'OUT_OF_STOCK' ELSE 'IN_STOCK' END,g%13<>0,
        CASE WHEN g%9=0 THEN now()-interval '2 hours' ELSE now() END
      FROM generate_series(1,250) g`);
    await db.pool.query(`INSERT INTO store_products(supplier_product_id,display_name,
      display_description,usage_instructions,warranty_policy,sale_price_vnd,sellable,
      sort_order,overrides_updated_at,reviewed_cost_price_vnd)
      SELECT p.id,p.name,repeat('description ',300),repeat('instructions ',200),
        repeat('warranty ',200),CASE WHEN n%5=0 THEN NULL WHEN n%17=0 THEN 900 ELSE 2000 END,
        n%3<>0,n%5,now(),CASE WHEN n%19=0 THEN 500 ELSE 1000 END
      FROM supplier_products p CROSS JOIN LATERAL
        (SELECT split_part(p.supplier_product_id,'-',2)::int n) value`);
    await db.pool
      .query(`INSERT INTO audit_logs(action,aggregate_type,aggregate_id,actor_subject,metadata)
      SELECT 'STORE_PRODUCT_UPDATED','store_product',id,'test:egress','{"fields":["title"]}'
      FROM store_products WHERE sort_order<>1`);
    const products = Array.from({ length: 500 }, (_, index) => ({
      supplierId: 'canboso',
      externalId: String(index),
      title: `Snapshot ${index}`,
      description: 'catalog fixture '.repeat(160),
      productType: 'account',
      price: { amount: '1000', currency: 'VND' },
      stockCount: 10,
      stockStatus: 'IN_STOCK',
      metadata: {},
    }));
    for (const id of ['canboso', 'vuavia']) {
      await db.pool.query(
        `INSERT INTO supplier_read_state(supplier_id,endpoint,data,fetched_at,last_attempt_at)
        VALUES($1,'products',$2::jsonb,now(),now()),($1,'orders',$2::jsonb,now(),now())`,
        [id, JSON.stringify(products)],
      );
    }
    await db.pool
      .query(`INSERT INTO catalog_sync_runs(kind,status,actor_subject,started_at,completed_at)
      SELECT 'FULL','SUCCEEDED','test:egress',now()-make_interval(secs=>g),
        now()-make_interval(secs=>g) FROM generate_series(1,60) g`);
    const policy = {
      minMarginBps: 1000,
      maxAgeSeconds: 3600,
      lowBalanceVnd: 100000,
      costIncreaseHaltBps: 1000,
    };
    const registry = new SupplierRegistry();
    const vuaviaAdapter = createVuaviaSupplierAdapter({
      apiKey: 'isolated-fixture',
      fetchImpl: async () => {
        throw new Error('FIXTURE_EXTERNAL_HTTP_PROHIBITED');
      },
    });
    return {
      ...db,
      policy,
      products,
      registry,
      vuaviaAdapter,
      admin: new CatalogAdminRead(db.pool, policy, new CatalogSupplierRegistry(db.pool)),
      operations: new CatalogOperationsRead(db.pool, policy),
      canboso: new CanbosoReadService(db.pool, registry, true),
      vuavia: new VuaviaReadService(db.pool, vuaviaAdapter),
    };
  } catch (error) {
    await db.close();
    throw error;
  }
}
