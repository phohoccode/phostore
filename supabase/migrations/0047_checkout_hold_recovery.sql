BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
CREATE INDEX IF NOT EXISTS checkout_customer_product_idx ON orders(customer_id,store_product_id,created_at DESC);
CREATE INDEX IF NOT EXISTS checkout_owner_product_idx ON orders(owner_telegram_snapshot,store_product_id,created_at DESC);

CREATE OR REPLACE FUNCTION release_checkout_intent_stock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 -- A replacement payment attempt retains the original order's hold.
 IF NEW.status IN ('EXPIRED','CANCELED','FAILED') AND NEW.superseded_by IS NULL THEN
  UPDATE checkout_stock_reservations SET state='RELEASED' WHERE order_id=NEW.order_id AND state='HELD';
 ELSIF NEW.status='PAID' AND OLD.status IS DISTINCT FROM NEW.status THEN
  -- A verified on-time receipt can win a cancellation race. Restore its hold
  -- before the purchase job is made visible in the same transaction.
  UPDATE checkout_stock_reservations SET state='HELD' WHERE order_id=NEW.order_id AND state='RELEASED';
 END IF;
 RETURN NEW;
END $$;

-- Normalize only holds, without modifying captured payment or order history.
UPDATE checkout_stock_reservations r SET state='RELEASED'
 FROM orders o WHERE o.id=r.order_id AND r.state='HELD'
 AND (o.refund_state='REFUNDED' OR o.purchase_state='PURCHASE_FAILED');
UPDATE checkout_stock_reservations r SET state='HELD'
 FROM orders o WHERE o.id=r.order_id AND r.state='RELEASED'
 AND o.payment_state='PAID' AND o.purchase_state NOT IN ('PURCHASED','PURCHASE_FAILED')
 AND o.refund_state<>'REFUNDED'
 AND EXISTS(SELECT 1 FROM payment_intents i WHERE i.order_id=o.id AND i.superseded_by IS NULL AND i.status='PAID');
COMMIT;
