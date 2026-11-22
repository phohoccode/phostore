BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

CREATE TABLE api_v2_website_deliveries (
  purchase_id uuid PRIMARY KEY REFERENCES api_v2_supplier_purchases(id),
  delivery_id uuid NOT NULL UNIQUE REFERENCES api_v2_delivery_records(id),
  state text NOT NULL CHECK(state IN ('PUBLISHED','FAILED')),
  acknowledgement_ids text[] NOT NULL DEFAULT '{}',
  last_error text CHECK(last_error IN ('INVALID_ARTIFACT','PAYMENT_REVIEW')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((state='PUBLISHED' AND cardinality(acknowledgement_ids) BETWEEN 2 AND 12 AND last_error IS NULL)
    OR (state='FAILED' AND cardinality(acknowledgement_ids)=0 AND last_error IS NOT NULL))
);
CREATE FUNCTION api_v2_guard_website_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE part int;
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'API_V2_WEBSITE_DELIVERY_IMMUTABLE'; END IF;
  IF TG_OP='UPDATE' AND (
    OLD.state='PUBLISHED' OR ROW(NEW.purchase_id,NEW.delivery_id) IS DISTINCT FROM ROW(OLD.purchase_id,OLD.delivery_id)
  ) THEN RAISE EXCEPTION 'API_V2_WEBSITE_DELIVERY_IMMUTABLE'; END IF;
  IF NOT EXISTS(
    SELECT 1 FROM api_v2_delivery_records d JOIN api_v2_supplier_purchases p ON p.id=d.purchase_id
    JOIN api_v2_payments v ON v.id=p.payment_id AND v.checkout_intent_id=p.checkout_intent_id
    JOIN api_v2_checkout_intents q ON q.id=p.checkout_intent_id AND q.customer_id=p.customer_id
    WHERE p.id=NEW.purchase_id AND d.id=NEW.delivery_id AND d.event_key=p.confirmed_event_key
      AND p.state='CONFIRMED' AND NOT p.needs_review AND d.state='SEALED' AND d.delivery_count=p.quantity
      AND q.owner_telegram_snapshot IS NULL AND v.mode='LIVE'
      AND (NEW.state='FAILED' OR (
        v.status='PAID' AND NOT v.needs_review AND v.currency='VND' AND v.amount_vnd=q.total_vnd
        AND EXISTS(SELECT 1 FROM api_v2_payment_inbox i WHERE i.payment_id=v.id AND i.result='PAID'
          AND i.signature_verified AND i.processed_at IS NOT NULL AND i.receipt_hash=v.receipt_hash
          AND i.merchant_fingerprint=v.merchant_fingerprint AND i.order_code=v.order_code
          AND i.link_id=v.provider_link_id AND i.amount_vnd=v.amount_vnd AND i.currency='VND')
        AND EXISTS(SELECT 1 FROM api_v2_payment_outbox o WHERE o.payment_id=v.id AND o.kind='PAYMENT_CONFIRMED')
        AND NOT EXISTS(SELECT 1 FROM api_v2_refund_requests r WHERE r.payment_id=v.id
          AND r.status IN ('PENDING_CONFIRMATION','REFUNDED'))
      ))
  ) THEN RAISE EXCEPTION 'API_V2_WEBSITE_DELIVERY_BINDING_INVALID'; END IF;
  IF NEW.state='PUBLISHED' THEN
    FOR part IN 1..cardinality(NEW.acknowledgement_ids) LOOP
      IF NEW.acknowledgement_ids[part] IS DISTINCT FROM 'WEB:'||NEW.delivery_id::text||':'||part::text
        THEN RAISE EXCEPTION 'API_V2_WEBSITE_ACK_INVALID'; END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER api_v2_website_delivery_guard BEFORE INSERT OR UPDATE OR DELETE
  ON api_v2_website_deliveries FOR EACH ROW EXECUTE FUNCTION api_v2_guard_website_delivery();
ALTER TABLE api_v2_website_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api_v2_website_deliveries FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON api_v2_website_deliveries FROM anon;
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON api_v2_website_deliveries FROM authenticated;
  END IF;
END $$;
COMMIT;
