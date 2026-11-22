BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

-- Wallet payments and top-ups are additive. Existing QR rows retain their
-- original constraints and state machine transitions.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_provider_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_provider_check
  CHECK (payment_provider IS NULL OR payment_provider IN ('PAYOS','WALLET'));
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_provider_check;
ALTER TABLE payments ADD CONSTRAINT payments_provider_check
  CHECK (provider IN ('PAYOS','TELEGRAM_STARS','WALLET'));
ALTER TABLE payment_intents DROP CONSTRAINT IF EXISTS payment_intents_payment_provider_check;
ALTER TABLE payment_intents ADD CONSTRAINT payment_intents_payment_provider_check
  CHECK (payment_provider IN ('PAYOS','WALLET'));
ALTER TABLE payment_intents ALTER COLUMN order_code DROP NOT NULL;
ALTER TABLE payment_event_inbox ADD COLUMN IF NOT EXISTS signed_merchant_fingerprint text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'PAYOS_QR';
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_method_check CHECK(payment_method IN ('PAYOS_QR','WALLET'));
ALTER TABLE orders DROP CONSTRAINT IF EXISTS p04_order_complete;
ALTER TABLE orders ADD CONSTRAINT p04_order_complete CHECK(payment_mode IS NULL OR (
 product_title_snapshot IS NOT NULL AND product_version_snapshot IS NOT NULL AND product_version_snapshot>0 AND effective_sellable_snapshot IS NOT NULL AND effective_sellable_snapshot=true
 AND owner_telegram_snapshot IS NOT NULL AND total_snapshot_vnd IS NOT NULL
 AND payment_expires_at IS NOT NULL AND payment_expires_at>created_at AND sales_channel IS NOT NULL AND sales_channel IN ('TELEGRAM_QR','WEBSITE')
 AND payment_provider IS NOT NULL AND payment_provider IN ('PAYOS','WALLET') AND payment_currency IS NOT NULL AND payment_currency='VND'
 AND total_snapshot_vnd=sale_price_snapshot_vnd::numeric*quantity-COALESCE((discount_snapshot->>'discountVnd')::bigint,0)));

CREATE TABLE IF NOT EXISTS customer_wallets (
  customer_id uuid PRIMARY KEY REFERENCES customers(id) ON DELETE RESTRICT,
  currency text NOT NULL DEFAULT 'VND' CHECK(currency='VND'),
  available_balance_vnd bigint NOT NULL DEFAULT 0 CHECK(available_balance_vnd>=0 AND available_balance_vnd<=9007199254740991),
  version bigint NOT NULL DEFAULT 0 CHECK(version>=0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wallet_ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customer_wallets(customer_id) ON DELETE RESTRICT,
  direction text NOT NULL CHECK(direction IN ('CREDIT','DEBIT')),
  operation_type text NOT NULL CHECK(operation_type IN ('TOPUP_CREDIT','WALLET_PAYMENT','WALLET_REFUND')),
  amount_vnd bigint NOT NULL CHECK(amount_vnd>0 AND amount_vnd<=9007199254740991),
  source_type text NOT NULL CHECK(source_type IN ('WALLET_TOPUP','ORDER','WALLET_REFUND')),
  source_id uuid NOT NULL,
  idempotency_key text NOT NULL UNIQUE CHECK(length(idempotency_key) BETWEEN 8 AND 128),
  balance_before_vnd bigint NOT NULL CHECK(balance_before_vnd>=0),
  balance_after_vnd bigint NOT NULL CHECK(balance_after_vnd>=0),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(source_type,source_id,operation_type)
);
CREATE INDEX IF NOT EXISTS wallet_ledger_customer_idx ON wallet_ledger_entries(customer_id,created_at DESC,id DESC);

CREATE TABLE IF NOT EXISTS wallet_topups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customer_wallets(customer_id) ON DELETE RESTRICT,
  amount_vnd bigint NOT NULL CHECK(amount_vnd>0 AND amount_vnd<=9007199254740991),
  currency text NOT NULL DEFAULT 'VND' CHECK(currency='VND'),
  status text NOT NULL DEFAULT 'CREATED' CHECK(status IN ('CREATED','PENDING','PAID_CREDITED','EXPIRED','FAILED','RECONCILIATION_REQUIRED')),
  idempotency_key text NOT NULL UNIQUE CHECK(length(idempotency_key) BETWEEN 8 AND 128),
  payos_order_code bigint NOT NULL UNIQUE CHECK(payos_order_code>0),
  payos_payment_link_id text UNIQUE,
  payos_reference text UNIQUE,
  merchant_fingerprint text,
  description text NOT NULL CHECK(length(description) BETWEEN 1 AND 25),
  qr_payload text,
  checkout_url text,
  expires_at timestamptz NOT NULL,
  mode text NOT NULL CHECK(mode IN ('TEST','LIVE')),
  reconciliation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wallet_topups_customer_idx ON wallet_topups(customer_id,created_at DESC);
CREATE INDEX IF NOT EXISTS wallet_topups_pending_idx ON wallet_topups(status,expires_at) WHERE status IN ('CREATED','PENDING','RECONCILIATION_REQUIRED');

CREATE TABLE IF NOT EXISTS wallet_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES orders(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES customer_wallets(customer_id) ON DELETE RESTRICT,
  original_debit_id uuid NOT NULL REFERENCES wallet_ledger_entries(id) ON DELETE RESTRICT,
  refund_ledger_id uuid REFERENCES wallet_ledger_entries(id) ON DELETE RESTRICT,
  amount_vnd bigint NOT NULL CHECK(amount_vnd>0 AND amount_vnd<=9007199254740991),
  reason text NOT NULL CHECK(length(reason) BETWEEN 3 AND 500),
  status text NOT NULL DEFAULT 'REFUNDED' CHECK(status='REFUNDED'),
  actor_subject text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION guard_wallet_ledger_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'WALLET_LEDGER_APPEND_ONLY'; END $$;
DROP TRIGGER IF EXISTS wallet_ledger_append_only ON wallet_ledger_entries;
CREATE TRIGGER wallet_ledger_append_only BEFORE UPDATE OR DELETE ON wallet_ledger_entries FOR EACH ROW EXECUTE FUNCTION guard_wallet_ledger_append_only();

CREATE OR REPLACE FUNCTION wallet_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at=clock_timestamp(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS customer_wallets_updated_at ON customer_wallets;
CREATE TRIGGER customer_wallets_updated_at BEFORE UPDATE ON customer_wallets FOR EACH ROW EXECUTE FUNCTION wallet_updated_at();
DROP TRIGGER IF EXISTS wallet_topups_updated_at ON wallet_topups;
CREATE TRIGGER wallet_topups_updated_at BEFORE UPDATE ON wallet_topups FOR EACH ROW EXECUTE FUNCTION wallet_updated_at();

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['customer_wallets','wallet_ledger_entries','wallet_topups','wallet_refunds'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
    IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon',t); END IF;
    IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated',t); END IF;
  END LOOP;
END $$;

COMMIT;
