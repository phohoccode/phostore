import { createHash } from 'node:crypto';
import type { CatalogCategory, CatalogProduct } from '@sumistore/sumistore';
import {
  CatalogError,
  type CatalogTransaction,
  type SyncPolicy,
  type SyncInput,
} from './sync-types.js';

function catalogLog(
  event: string,
  fields: Record<string, string | number | boolean | null | undefined>,
): void {
  console.info(JSON.stringify({ service: 'catalog-sync', event, ...fields }));
}

/** Transactional catalog persistence and full-sync stock reconciliation. */
export class CatalogSyncPersistence {
  constructor(private readonly policy: Pick<SyncPolicy, 'batchSize' | 'maxMissingBps'>) {}
  async persist(
    client: CatalogTransaction,
    id: string,
    products: CatalogProduct[],
    categories: CatalogCategory[],
    kind: SyncInput['kind'],
    signal: AbortSignal,
  ): Promise<void> {
    const full = kind === 'FULL';
    const categoryMap = new Map(categories.map((c) => [c.externalId, c.name]));
    for (const p of products)
      if (p.categoryId && p.categoryName) categoryMap.set(p.categoryId, p.categoryName);
    const categoryRows = [...categoryMap].map(([external_id, name]) => ({ external_id, name }));
    for (
      let batchIndex = 0;
      batchIndex < categoryRows.length;
      batchIndex += this.policy.batchSize
    ) {
      signal.throwIfAborted();
      const batch = categoryRows.slice(batchIndex, batchIndex + this.policy.batchSize);
      const started = Date.now();
      await client.query(
        `WITH input AS (SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(external_id text,name text))
         INSERT INTO categories(supplier_category_id,name,active,fetched_at)
         SELECT external_id,name,true,now() FROM input
         ON CONFLICT(supplier_category_id) DO UPDATE SET name=excluded.name,active=true,fetched_at=now()`,
        [JSON.stringify(batch)],
      );
      catalogLog('phase.end', {
        runId: id,
        kind,
        phase: 'db.persist.categories',
        batchIndex: Math.floor(batchIndex / this.policy.batchSize),
        rowsWritten: batch.length,
        elapsedMs: Date.now() - started,
      });
    }
    let inserted = 0,
      updated = 0,
      unchanged = 0;
    const productRows = products.map((p) => ({
      external_id: p.externalId,
      category_id: p.categoryId ?? null,
      title: p.title,
      description: p.description ?? null,
      cost_vnd: p.costVnd ?? null,
      stock_count: p.stockCount ?? null,
      stock_status: p.stockStatus,
      active: p.active,
      fingerprint: createHash('sha256').update(JSON.stringify(p)).digest('hex'),
    }));
    for (let batchIndex = 0; batchIndex < productRows.length; batchIndex += this.policy.batchSize) {
      signal.throwIfAborted();
      const batch = productRows.slice(batchIndex, batchIndex + this.policy.batchSize);
      const started = Date.now();
      const result = await client.query<{
        inserted: number;
        updated: number;
        unchanged: number;
        rows_written: number;
      }>(
        `WITH input AS (
           SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(
             external_id text, category_id text, title text, description text,
             cost_vnd bigint, stock_count integer, stock_status text, active boolean, fingerprint text
           )
         ), existing AS (
           SELECT sp.supplier_product_id,sp.payload_fingerprint
           FROM supplier_products sp JOIN input i ON i.external_id=sp.supplier_product_id
           FOR UPDATE
         ), counts AS (
           SELECT count(*) FILTER (WHERE e.supplier_product_id IS NULL)::integer AS inserted,
                  count(*) FILTER (WHERE e.supplier_product_id IS NOT NULL AND e.payload_fingerprint IS DISTINCT FROM i.fingerprint)::integer AS updated,
                  count(*) FILTER (WHERE e.supplier_product_id IS NOT NULL AND e.payload_fingerprint=i.fingerprint)::integer AS unchanged
           FROM input i LEFT JOIN existing e ON e.supplier_product_id=i.external_id
         ), upserted AS (
           INSERT INTO supplier_products(
             supplier_product_id,external_category_id,category_id,name,description,cost_price_vnd,stock_qty,stock_status,
             supplier_active,payload_fingerprint,last_seen_run_id,synced_at,raw_metadata
           )
           SELECT i.external_id,i.category_id,c.id,i.title,i.description,i.cost_vnd,i.stock_count,i.stock_status,
                  i.active,i.fingerprint,$2,now(),'{}'::jsonb
           FROM input i LEFT JOIN categories c ON c.supplier_category_id=i.category_id
           ON CONFLICT(supplier_product_id) DO UPDATE SET
             external_category_id=excluded.external_category_id,category_id=excluded.category_id,name=excluded.name,
             description=COALESCE(excluded.description,supplier_products.description),cost_price_vnd=excluded.cost_price_vnd,
             stock_qty=excluded.stock_qty,stock_status=excluded.stock_status,supplier_active=excluded.supplier_active,
             payload_fingerprint=excluded.payload_fingerprint,last_seen_run_id=excluded.last_seen_run_id,synced_at=now(),raw_metadata='{}'::jsonb
           RETURNING id,supplier_product_id,name,description
         ), store_rows AS (
           INSERT INTO store_products(supplier_product_id,display_name,display_description,sellable)
           SELECT u.id,u.name,u.description,false FROM upserted u
           ON CONFLICT(supplier_product_id) DO NOTHING
           RETURNING 1
         )
         SELECT counts.inserted,counts.updated,counts.unchanged,
                (SELECT count(*)::integer FROM upserted) AS rows_written
         FROM counts`,
        [JSON.stringify(batch), id],
      );
      const counts = result.rows[0] ?? { inserted: 0, updated: 0, unchanged: 0, rows_written: 0 };
      inserted += Number(counts.inserted);
      updated += Number(counts.updated);
      unchanged += Number(counts.unchanged);
      catalogLog('phase.end', {
        runId: id,
        kind,
        phase: 'db.persist.products',
        batchIndex: Math.floor(batchIndex / this.policy.batchSize),
        rowsWritten: Number(counts.rows_written),
        elapsedMs: Date.now() - started,
      });
    }
    let unavailable = 0;
    if (full) {
      const previous = await client.query(
        "SELECT id FROM catalog_sync_runs WHERE kind='FULL' AND status='SUCCEEDED' LIMIT 1",
      );
      const missing = Number(
        (
          await client.query(
            'SELECT count(*)::integer AS count FROM supplier_products WHERE supplier_active AND last_seen_run_id IS DISTINCT FROM $1',
            [id],
          )
        ).rows[0]?.count ?? 0,
      );
      if (products.length === 0) throw new CatalogError('EMPTY_CATALOG');
      if (
        previous.rowCount &&
        missing * 10000 > (products.length + missing) * this.policy.maxMissingBps
      )
        throw new CatalogError('SUSPICIOUS_CATALOG_SHRINK');
      // First successful full sync establishes the baseline; never disable pre-existing unknown rows then.
      if (previous.rowCount) {
        unavailable =
          (
            await client.query(
              'UPDATE supplier_products SET supplier_active=false WHERE supplier_active AND last_seen_run_id IS DISTINCT FROM $1',
              [id],
            )
          ).rowCount ?? 0;
        await client.query(
          "UPDATE categories SET active=false WHERE supplier_category_id NOT LIKE 'vuavia:%' AND supplier_category_id NOT LIKE 'canboso:%' AND supplier_category_id NOT LIKE 'nghienai:%' AND supplier_category_id NOT LIKE 'lehai:%' AND supplier_category_id<>ALL($1::text[])",
          [[...categoryMap.keys()]],
        );
      }
    }
    await client.query(
      'UPDATE catalog_sync_runs SET products_seen=$2,products_written=$2,categories_seen=$3,unavailable_count=$4 WHERE id=$1',
      [id, products.length, categoryMap.size, unavailable],
    );
    await client.query(
      'UPDATE catalog_sync_runs SET inserted_count=$2,updated_count=$3,unchanged_count=$4 WHERE id=$1',
      [id, inserted, updated, unchanged],
    );
  }
}
