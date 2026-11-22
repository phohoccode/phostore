-- Separate live approval from sandbox controls. This migration grants no ownership.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

ALTER TABLE api_v2_payment_runtime_control
  ADD COLUMN live_approval_reference text,
  ADD COLUMN live_cutover_at timestamptz,
  ADD CHECK ((live_approval_reference IS NULL AND live_cutover_at IS NULL) OR
    (NULLIF(btrim(live_approval_reference),'') IS NOT NULL AND live_cutover_at IS NOT NULL));

ALTER TABLE api_v2_fulfillment_supplier_control
  ADD COLUMN live_approval_reference text,
  ADD COLUMN live_credential_fingerprint text,
  ADD COLUMN live_cutover_at timestamptz,
  ADD CHECK ((live_approval_reference IS NULL AND live_credential_fingerprint IS NULL AND live_cutover_at IS NULL) OR
    (NULLIF(btrim(live_approval_reference),'') IS NOT NULL AND live_credential_fingerprint IS NOT NULL
     AND live_credential_fingerprint ~ '^[a-f0-9]{64}$' AND live_cutover_at IS NOT NULL));

ALTER TABLE api_v2_purchase_dispatch_fences
  ADD COLUMN mode text NOT NULL DEFAULT 'TEST' CHECK(mode IN ('TEST','LIVE')),
  ADD COLUMN credential_fingerprint text CHECK(credential_fingerprint ~ '^[a-f0-9]{64}$'),
  ADD CHECK ((mode='LIVE')=(credential_fingerprint IS NOT NULL));

CREATE FUNCTION api_v2_guard_live_purchase_fence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS(
    SELECT 1 FROM api_v2_supplier_purchases s JOIN api_v2_payments p ON p.id=s.payment_id
    JOIN api_v2_fulfillment_supplier_control c ON c.supplier_id=s.supplier_id
    JOIN api_v2_fulfillment_runtime_control rt ON rt.singleton
    WHERE s.id=NEW.purchase_id AND s.dispatch_token=NEW.dispatch_token AND s.state='DISPATCHING'
      AND NOT s.needs_review AND p.status='PAID' AND NOT p.needs_review AND p.mode=NEW.mode
      AND rt.enabled AND rt.owner='API_V2' AND rt.approval_reference IS NOT NULL
      AND c.enabled AND c.approval_reference IS NOT NULL
      AND (NEW.mode='TEST' OR (
        c.live_credential_fingerprint=NEW.credential_fingerprint AND c.live_approval_reference IS NOT NULL
        AND p.created_at>=c.live_cutover_at AND c.live_cutover_at<=clock_timestamp()
        AND EXISTS(SELECT 1 FROM api_v2_supplier_funding_reservations f WHERE f.purchase_id=s.id
          AND f.state='RESERVED' AND f.supplier_id=s.supplier_id AND f.amount_vnd=s.total_cost_vnd)
      ))
  ) THEN RAISE EXCEPTION 'API_V2_PURCHASE_FENCE_NOT_AUTHORIZED'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER api_v2_live_purchase_fence_guard BEFORE INSERT ON api_v2_purchase_dispatch_fences
  FOR EACH ROW EXECUTE FUNCTION api_v2_guard_live_purchase_fence();

CREATE FUNCTION api_v2_guard_live_payment_dispatch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS(
    SELECT 1 FROM api_v2_payments p JOIN api_v2_payment_runtime_control c ON c.singleton
    WHERE p.id=NEW.payment_id AND p.mode='LIVE' AND c.owner='API_V2' AND c.enabled
      AND c.merchant_fingerprint=p.merchant_fingerprint AND c.approval_reference IS NOT NULL
      AND c.live_approval_reference IS NOT NULL AND p.created_at>=c.live_cutover_at
      AND c.live_cutover_at<=clock_timestamp()
  ) THEN RAISE EXCEPTION 'API_V2_PAYMENT_DISPATCH_NOT_AUTHORIZED'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER api_v2_live_payment_dispatch_guard BEFORE INSERT ON api_v2_payment_dispatches
  FOR EACH ROW EXECUTE FUNCTION api_v2_guard_live_payment_dispatch();
COMMIT;
