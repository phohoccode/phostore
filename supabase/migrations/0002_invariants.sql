BEGIN;
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['customers','categories','supplier_products','store_products','orders','payments','supplier_purchases','fulfillments','worker_jobs'] LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I',t||'_updated_at',t);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()',t||'_updated_at',t);
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION guard_order_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.sale_price_snapshot_vnd <> OLD.sale_price_snapshot_vnd OR NEW.quantity <> OLD.quantity OR NEW.cost_price_snapshot_vnd IS DISTINCT FROM OLD.cost_price_snapshot_vnd THEN RAISE EXCEPTION 'ORDER_SNAPSHOT_IMMUTABLE'; END IF;
 IF NEW.payment_state <> OLD.payment_state AND NOT (
  (OLD.payment_state='PENDING_PAYMENT' AND NEW.payment_state IN ('PAID','PAYMENT_EXPIRED','PAYMENT_MISMATCH','PAYMENT_RECONCILING')) OR
  (OLD.payment_state IN ('PAYMENT_EXPIRED','PAYMENT_MISMATCH') AND NEW.payment_state='PAYMENT_RECONCILING') OR
  (OLD.payment_state='PAYMENT_RECONCILING' AND NEW.payment_state IN ('PAID','PAYMENT_EXPIRED','PAYMENT_MISMATCH'))
 ) THEN RAISE EXCEPTION 'ILLEGAL_PAYMENT_TRANSITION'; END IF;
 IF NEW.purchase_state <> OLD.purchase_state AND NOT (
  (OLD.purchase_state='NOT_QUEUED' AND NEW.purchase_state='QUEUED' AND NEW.payment_state='PAID') OR
  (OLD.purchase_state='QUEUED' AND NEW.purchase_state='PURCHASING' AND NEW.payment_state='PAID') OR
  (OLD.purchase_state='PURCHASING' AND NEW.purchase_state IN ('RECONCILING','PURCHASE_FAILED','PURCHASED')) OR
  (OLD.purchase_state='RECONCILING' AND NEW.purchase_state IN ('PURCHASED','PURCHASE_FAILED'))
 ) THEN RAISE EXCEPTION 'ILLEGAL_PURCHASE_TRANSITION'; END IF;
 IF NEW.fulfillment_state <> OLD.fulfillment_state AND NOT (
  (OLD.fulfillment_state='NOT_READY' AND NEW.fulfillment_state='DELIVERING' AND NEW.purchase_state='PURCHASED') OR
  (OLD.fulfillment_state='DELIVERING' AND NEW.fulfillment_state IN ('DELIVERED','DELIVERY_FAILED')) OR
  (OLD.fulfillment_state='DELIVERY_FAILED' AND NEW.fulfillment_state='DELIVERING')
 ) THEN RAISE EXCEPTION 'ILLEGAL_FULFILLMENT_TRANSITION'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_state_guard ON orders;
CREATE TRIGGER orders_state_guard BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION guard_order_transition();

ALTER TABLE worker_jobs ADD CONSTRAINT worker_jobs_lease_consistent CHECK (
 (state='RUNNING' AND locked_by IS NOT NULL AND lease_token IS NOT NULL AND lease_expires_at IS NOT NULL) OR
 (state<>'RUNNING' AND locked_by IS NULL AND lease_token IS NULL AND lease_expires_at IS NULL)
);
ALTER TABLE payments ADD CONSTRAINT payments_payos_fields CHECK (provider<>'PAYOS' OR (amount_vnd IS NOT NULL AND amount_vnd>0 AND currency='VND' AND payos_order_code IS NOT NULL));
ALTER TABLE payments ADD CONSTRAINT payments_ordercode_positive CHECK (payos_order_code IS NULL OR payos_order_code>0);

REVOKE ALL ON customers,customer_links,categories,supplier_products,store_products,orders,payments,supplier_purchases,purchase_attempts,fulfillments,delivery_attempts,worker_jobs,admin_users,settings,audit_logs,telegram_updates FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;
COMMIT;
