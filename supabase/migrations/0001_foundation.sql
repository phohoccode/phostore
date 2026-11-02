BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS customers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, telegram_user_id text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), CHECK (email IS NULL OR length(email) <= 320)
);
CREATE UNIQUE INDEX IF NOT EXISTS customers_telegram_user_id_uidx ON customers(telegram_user_id) WHERE telegram_user_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS customer_links (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE, token_hash text NOT NULL UNIQUE, telegram_user_id text NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz, attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS customer_links_active_idx ON customer_links(token_hash,expires_at) WHERE used_at IS NULL;

CREATE TABLE IF NOT EXISTS categories (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), supplier_category_id text NOT NULL UNIQUE, name text NOT NULL, active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS supplier_products (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), supplier_product_id text NOT NULL UNIQUE, category_id uuid REFERENCES categories(id) ON DELETE SET NULL, name text NOT NULL, description text, cost_price_vnd bigint CHECK (cost_price_vnd IS NULL OR cost_price_vnd >= 0), stock_qty integer CHECK (stock_qty IS NULL OR stock_qty >= 0), raw_metadata jsonb NOT NULL DEFAULT '{}'::jsonb, synced_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS store_products (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), supplier_product_id uuid NOT NULL UNIQUE REFERENCES supplier_products(id) ON DELETE RESTRICT, display_name text NOT NULL, display_description text, sale_price_vnd bigint CHECK (sale_price_vnd IS NULL OR sale_price_vnd > 0), sellable boolean NOT NULL DEFAULT false, margin_floor_bps integer NOT NULL DEFAULT 1000 CHECK (margin_floor_bps >= 0), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS store_products_sellable_idx ON store_products(sellable) WHERE sellable=true;

CREATE TABLE IF NOT EXISTS orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), public_code text NOT NULL UNIQUE, customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE RESTRICT, store_product_id uuid REFERENCES store_products(id) ON DELETE RESTRICT, quantity integer NOT NULL CHECK (quantity > 0), sale_price_snapshot_vnd bigint NOT NULL CHECK (sale_price_snapshot_vnd > 0), cost_price_snapshot_vnd bigint CHECK (cost_price_snapshot_vnd IS NULL OR cost_price_snapshot_vnd >= 0), payment_state text NOT NULL DEFAULT 'PENDING_PAYMENT' CHECK (payment_state IN ('PENDING_PAYMENT','PAID','PAYMENT_EXPIRED','PAYMENT_MISMATCH','PAYMENT_RECONCILING')), purchase_state text NOT NULL DEFAULT 'NOT_QUEUED' CHECK (purchase_state IN ('NOT_QUEUED','QUEUED','PURCHASING','RECONCILING','PURCHASE_FAILED','PURCHASED')), fulfillment_state text NOT NULL DEFAULT 'NOT_READY' CHECK (fulfillment_state IN ('NOT_READY','DELIVERING','DELIVERED','DELIVERY_FAILED')), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_customer_idx ON orders(customer_id,created_at DESC);

CREATE TABLE IF NOT EXISTS payments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT, provider text NOT NULL CHECK (provider IN ('PAYOS','TELEGRAM_STARS')), provider_event_id text, provider_transaction_id text, payos_order_code bigint, payos_payment_link_id text, amount_vnd bigint CHECK (amount_vnd >= 0), currency text NOT NULL DEFAULT 'VND', status text NOT NULL CHECK (status IN ('PENDING','PAID','EXPIRED','CANCELLED','MISMATCH','RECONCILING')), raw_safe_metadata jsonb NOT NULL DEFAULT '{}'::jsonb, received_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS payments_provider_event_uidx ON payments(provider,provider_event_id) WHERE provider_event_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS payments_provider_tx_uidx ON payments(provider,provider_transaction_id) WHERE provider_transaction_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS payments_payos_order_uidx ON payments(payos_order_code) WHERE payos_order_code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS payments_payos_link_uidx ON payments(payos_payment_link_id) WHERE payos_payment_link_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS payments_order_idx ON payments(order_id,created_at DESC);

CREATE TABLE IF NOT EXISTS supplier_purchases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL UNIQUE REFERENCES orders(id) ON DELETE RESTRICT, supplier_product_id text NOT NULL, partner_ref text NOT NULL UNIQUE, state text NOT NULL DEFAULT 'QUEUED' CHECK (state IN ('QUEUED','PURCHASING','RECONCILING','PURCHASED','FAILED')), supplier_order_code text, quantity integer NOT NULL CHECK (quantity > 0), last_error_code text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS purchase_attempts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), supplier_purchase_id uuid NOT NULL REFERENCES supplier_purchases(id) ON DELETE CASCADE, attempt_no integer NOT NULL CHECK (attempt_no > 0), outcome text NOT NULL CHECK (outcome IN ('STARTED','COMPLETED','FAILED','UNKNOWN')), supplier_order_code text, response_metadata jsonb NOT NULL DEFAULT '{}'::jsonb, started_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz, UNIQUE(supplier_purchase_id,attempt_no)
);

CREATE TABLE IF NOT EXISTS fulfillments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL UNIQUE REFERENCES orders(id) ON DELETE RESTRICT, ciphertext bytea, nonce bytea, auth_tag bytea, key_version text, state text NOT NULL DEFAULT 'NOT_READY' CHECK (state IN ('NOT_READY','DELIVERING','DELIVERED','DELIVERY_FAILED')), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), CHECK ((state='NOT_READY') OR (ciphertext IS NOT NULL AND nonce IS NOT NULL AND octet_length(nonce)=12 AND auth_tag IS NOT NULL AND octet_length(auth_tag)=16 AND key_version IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS delivery_attempts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fulfillment_id uuid NOT NULL REFERENCES fulfillments(id) ON DELETE CASCADE, channel text NOT NULL CHECK (channel IN ('WEBSITE','TELEGRAM')), attempt_no integer NOT NULL CHECK (attempt_no > 0), outcome text NOT NULL CHECK (outcome IN ('STARTED','SENT','FAILED')), error_code text, attempted_at timestamptz NOT NULL DEFAULT now(), UNIQUE(fulfillment_id,channel,attempt_no)
);

CREATE TABLE IF NOT EXISTS worker_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL CHECK (kind IN ('PURCHASE','DELIVERY','RECONCILIATION')), aggregate_id uuid REFERENCES orders(id) ON DELETE RESTRICT, dedupe_key text, payload jsonb NOT NULL DEFAULT '{}'::jsonb, state text NOT NULL DEFAULT 'QUEUED' CHECK (state IN ('QUEUED','RUNNING','SUCCEEDED','FAILED','RECONCILING')), attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0), next_run_at timestamptz NOT NULL DEFAULT now(), locked_by text, lease_token uuid, lease_expires_at timestamptz, last_error_code text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS worker_jobs_kind_dedupe_uidx ON worker_jobs(kind,dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS worker_jobs_claim_idx ON worker_jobs(state,next_run_at,lease_expires_at);
CREATE INDEX IF NOT EXISTS worker_jobs_aggregate_idx ON worker_jobs(aggregate_id);

CREATE TABLE IF NOT EXISTS admin_users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), auth_subject text NOT NULL UNIQUE, role text NOT NULL CHECK (role IN ('OWNER','ADMIN','SUPPORT','READONLY')), active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS settings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text NOT NULL UNIQUE, value jsonb NOT NULL, updated_by uuid REFERENCES admin_users(id) ON DELETE SET NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS audit_logs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), admin_user_id uuid REFERENCES admin_users(id) ON DELETE SET NULL, action text NOT NULL, aggregate_type text, aggregate_id uuid, metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS telegram_updates (
 update_id bigint PRIMARY KEY, received_at timestamptz NOT NULL DEFAULT now(), payload_hash text NOT NULL
);

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['customers','customer_links','categories','supplier_products','store_products','orders','payments','supplier_purchases','purchase_attempts','fulfillments','delivery_attempts','worker_jobs','admin_users','settings','audit_logs','telegram_updates'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 END LOOP;
END $$;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon; END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated; END IF;
END $$;
COMMIT;
