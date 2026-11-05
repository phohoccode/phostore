BEGIN;
-- Runtime capability migration: retain existing TEST Telegram rows while allowing
-- explicitly configured LIVE website payments. No existing row is rewritten.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_mode_check;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_sales_channel_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_mode_check CHECK (payment_mode IS NULL OR payment_mode IN ('TEST','LIVE'));
ALTER TABLE orders ADD CONSTRAINT orders_sales_channel_check CHECK (sales_channel IS NULL OR sales_channel IN ('TELEGRAM_QR','WEBSITE'));
ALTER TABLE orders DROP CONSTRAINT IF EXISTS p04_order_complete;
ALTER TABLE orders ADD CONSTRAINT p04_order_complete CHECK(payment_mode IS NULL OR (
 product_title_snapshot IS NOT NULL AND product_version_snapshot IS NOT NULL AND product_version_snapshot>0
 AND effective_sellable_snapshot IS NOT NULL AND effective_sellable_snapshot=true
 AND owner_telegram_snapshot IS NOT NULL AND total_snapshot_vnd IS NOT NULL
 AND total_snapshot_vnd=sale_price_snapshot_vnd::numeric*quantity
 AND payment_expires_at IS NOT NULL AND payment_expires_at>created_at
 AND sales_channel IS NOT NULL AND payment_provider='PAYOS' AND payment_currency='VND'
 AND ((payment_mode='TEST' AND sales_channel='TELEGRAM_QR') OR (payment_mode='LIVE' AND sales_channel='WEBSITE'))
));

ALTER TABLE payment_intents DROP CONSTRAINT IF EXISTS payment_intents_mode_check;
ALTER TABLE payment_intents DROP CONSTRAINT IF EXISTS payment_intents_sales_channel_check;
ALTER TABLE payment_intents ADD CONSTRAINT payment_intents_mode_check CHECK (mode IN ('TEST','LIVE'));
ALTER TABLE payment_intents ADD CONSTRAINT payment_intents_sales_channel_check CHECK (sales_channel IN ('TELEGRAM_QR','WEBSITE'));

ALTER TABLE payment_event_inbox DROP CONSTRAINT IF EXISTS payment_event_inbox_mode_check;
ALTER TABLE payment_event_inbox ADD CONSTRAINT payment_event_inbox_mode_check CHECK (mode IN ('TEST','LIVE'));
COMMIT;
