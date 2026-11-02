BEGIN;

-- Guard INSERT as well as UPDATE. A transition trigger alone cannot protect initial state.
ALTER TABLE orders ADD CONSTRAINT orders_purchase_requires_payment
 CHECK (purchase_state = 'NOT_QUEUED' OR payment_state = 'PAID');
ALTER TABLE orders ADD CONSTRAINT orders_fulfillment_requires_purchase
 CHECK (fulfillment_state = 'NOT_READY' OR
        (purchase_state = 'PURCHASED' AND payment_state = 'PAID'));
ALTER TABLE orders ADD COLUMN refund_state text NOT NULL DEFAULT 'NONE'
 CHECK (refund_state IN ('NONE', 'REFUND_PENDING', 'REFUNDED'));
ALTER TABLE orders ADD CONSTRAINT orders_refund_requires_known_outcome
 CHECK (refund_state = 'NONE' OR
        (payment_state = 'PAID' AND purchase_state NOT IN ('PURCHASING', 'RECONCILING')));

ALTER TABLE fulfillments ADD COLUMN delivery_id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE fulfillments ADD CONSTRAINT fulfillments_delivery_identity UNIQUE (delivery_id);
CREATE UNIQUE INDEX supplier_purchases_supplier_order_uidx
 ON supplier_purchases(supplier_order_code) WHERE supplier_order_code IS NOT NULL;
CREATE UNIQUE INDEX worker_jobs_kind_order_uidx
 ON worker_jobs(kind, aggregate_id) WHERE aggregate_id IS NOT NULL;
ALTER TABLE worker_jobs ADD CONSTRAINT worker_jobs_nonempty_dedupe
 CHECK (dedupe_key IS NULL OR length(dedupe_key) > 0);

CREATE OR REPLACE FUNCTION guard_refund_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.refund_state <> OLD.refund_state AND NOT (
  (OLD.refund_state = 'NONE' AND NEW.refund_state = 'REFUND_PENDING') OR
  (OLD.refund_state = 'REFUND_PENDING' AND NEW.refund_state = 'REFUNDED')
 ) THEN RAISE EXCEPTION 'ILLEGAL_REFUND_TRANSITION'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER orders_refund_guard BEFORE UPDATE ON orders
 FOR EACH ROW EXECUTE FUNCTION guard_refund_transition();

COMMIT;
