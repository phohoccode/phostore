BEGIN;
ALTER TABLE categories ADD COLUMN fetched_at timestamptz;
ALTER TABLE supplier_products ADD COLUMN supplier text NOT NULL DEFAULT 'SUMISTORE' CHECK (supplier='SUMISTORE');
ALTER TABLE supplier_products ADD COLUMN external_category_id text;
ALTER TABLE supplier_products ADD COLUMN supplier_active boolean NOT NULL DEFAULT false;
ALTER TABLE supplier_products ADD COLUMN stock_status text NOT NULL DEFAULT 'UNKNOWN' CHECK(stock_status IN ('IN_STOCK','OUT_OF_STOCK','UNKNOWN'));
ALTER TABLE supplier_products ADD COLUMN payload_fingerprint text;
ALTER TABLE supplier_products ADD COLUMN last_seen_run_id uuid;
UPDATE supplier_products SET stock_status=CASE WHEN stock_qty IS NULL THEN 'UNKNOWN' WHEN stock_qty=0 THEN 'OUT_OF_STOCK' ELSE 'IN_STOCK' END;
ALTER TABLE supplier_products ADD CONSTRAINT supplier_stock_semantics CHECK (
 (stock_qty IS NULL AND stock_status='UNKNOWN') OR (stock_qty=0 AND stock_status='OUT_OF_STOCK') OR (stock_qty>0 AND stock_status='IN_STOCK')
);
CREATE UNIQUE INDEX supplier_products_external_uidx ON supplier_products(supplier,supplier_product_id);
CREATE INDEX supplier_products_category_status_idx ON supplier_products(category_id,supplier_active,stock_status);
CREATE INDEX supplier_products_name_search_idx ON supplier_products USING gin(to_tsvector('simple',name));
ALTER TABLE store_products ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK(version>0);
ALTER TABLE store_products ADD COLUMN sort_order integer NOT NULL DEFAULT 0;
ALTER TABLE store_products ADD COLUMN overrides_updated_at timestamptz;
ALTER TABLE store_products ADD CONSTRAINT margin_floor_range CHECK(margin_floor_bps<=10000);

CREATE TABLE catalog_sync_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL CHECK(kind IN ('FULL','PARTIAL','PRODUCT','BALANCE')),
 status text NOT NULL DEFAULT 'RUNNING' CHECK(status IN ('RUNNING','SUCCEEDED','FAILED')),
 actor_subject text NOT NULL, started_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz,
 heartbeat_at timestamptz NOT NULL DEFAULT now(), pages integer NOT NULL DEFAULT 0 CHECK(pages>=0),
 products_seen integer NOT NULL DEFAULT 0 CHECK(products_seen>=0), categories_seen integer NOT NULL DEFAULT 0 CHECK(categories_seen>=0),
 products_written integer NOT NULL DEFAULT 0 CHECK(products_written>=0), unavailable_count integer NOT NULL DEFAULT 0 CHECK(unavailable_count>=0),
 error_code text, duration_ms integer CHECK(duration_ms>=0),
 CHECK ((status='RUNNING' AND completed_at IS NULL) OR (status<>'RUNNING' AND completed_at IS NOT NULL))
);
CREATE UNIQUE INDEX catalog_sync_one_running ON catalog_sync_runs((true)) WHERE status='RUNNING';
CREATE INDEX catalog_sync_completed_idx ON catalog_sync_runs(kind,completed_at DESC);
ALTER TABLE supplier_products ADD CONSTRAINT supplier_last_seen_run_fk FOREIGN KEY(last_seen_run_id) REFERENCES catalog_sync_runs(id);
CREATE TABLE supplier_balance_snapshots (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), amount_vnd bigint NOT NULL CHECK(amount_vnd>=0 AND amount_vnd<=9007199254740991),
 checked_at timestamptz NOT NULL DEFAULT now(), source text NOT NULL DEFAULT 'SUMISTORE' CHECK(source='SUMISTORE'),
 threshold_vnd bigint NOT NULL CHECK(threshold_vnd>=0 AND threshold_vnd<=9007199254740991),
 is_low boolean GENERATED ALWAYS AS (amount_vnd<threshold_vnd) STORED,
 sync_run_id uuid NOT NULL REFERENCES catalog_sync_runs(id)
);
CREATE INDEX balance_checked_idx ON supplier_balance_snapshots(checked_at DESC);
ALTER TABLE audit_logs ADD COLUMN actor_subject text;
ALTER TABLE catalog_sync_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_balance_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON catalog_sync_runs,supplier_balance_snapshots FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON catalog_sync_runs,supplier_balance_snapshots FROM anon; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON catalog_sync_runs,supplier_balance_snapshots FROM authenticated; END IF;
END $$;
COMMIT;
