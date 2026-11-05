BEGIN;
-- The purchase tables can represent a reviewed LIVE website order. Synthetic
-- authorization remains a separate TEST-only table and is never created here.
ALTER TABLE supplier_purchases DROP CONSTRAINT IF EXISTS supplier_purchases_mode_check;
ALTER TABLE supplier_purchases ADD CONSTRAINT supplier_purchases_mode_check CHECK (mode IS NULL OR mode IN ('TEST','LIVE'));
ALTER TABLE supplier_purchases DROP CONSTRAINT IF EXISTS supplier_purchases_customer_owner_snapshot_check;
ALTER TABLE supplier_purchases ADD CONSTRAINT supplier_purchases_customer_owner_snapshot_check
  CHECK (customer_owner_snapshot IS NULL OR customer_owner_snapshot ~ '^[A-Za-z0-9:_-]{1,128}$');
ALTER TABLE fulfillments DROP CONSTRAINT IF EXISTS fulfillments_owner_telegram_snapshot_check;
ALTER TABLE fulfillments ADD CONSTRAINT fulfillments_owner_telegram_snapshot_check
  CHECK (owner_telegram_snapshot IS NULL OR owner_telegram_snapshot ~ '^[A-Za-z0-9:_-]{1,128}$');
COMMIT;
