BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

ALTER TABLE api_v2_telegram_sessions
  ADD COLUMN quantity_product_id uuid,
  ADD COLUMN quantity_expires_at timestamptz,
  ADD CONSTRAINT api_v2_telegram_quantity_complete CHECK (
    (quantity_product_id IS NULL)=(quantity_expires_at IS NULL)
    AND (quantity_product_id IS NULL OR screen_kind='CATALOG')
  );

COMMIT;
