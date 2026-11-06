BEGIN;
-- Extend the channel/mode pair without weakening immutable checkout snapshots.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS p04_order_complete;
ALTER TABLE orders ADD CONSTRAINT p04_order_complete CHECK(payment_mode IS NULL OR (
 product_title_snapshot IS NOT NULL AND product_version_snapshot IS NOT NULL AND product_version_snapshot>0
 AND effective_sellable_snapshot IS NOT NULL AND effective_sellable_snapshot=true
 AND owner_telegram_snapshot IS NOT NULL AND total_snapshot_vnd IS NOT NULL
 AND total_snapshot_vnd=sale_price_snapshot_vnd::numeric*quantity
 AND payment_expires_at IS NOT NULL AND payment_expires_at>created_at
 AND sales_channel IS NOT NULL AND payment_provider='PAYOS' AND payment_currency='VND'
 AND ((payment_mode='TEST' AND sales_channel='TELEGRAM_QR')
   OR (payment_mode='LIVE' AND sales_channel IN ('TELEGRAM_QR','WEBSITE')))
));
COMMIT;
