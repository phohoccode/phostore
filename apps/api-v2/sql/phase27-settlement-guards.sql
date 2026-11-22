BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

CREATE TABLE api_v2_entitlement_claims (
 fingerprint text PRIMARY KEY CHECK(fingerprint ~ '^[a-f0-9]{64}$'),
 purchase_id uuid NOT NULL REFERENCES api_v2_supplier_purchases(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE api_v2_fulfillment_reviews DROP CONSTRAINT api_v2_fulfillment_reviews_reason_check;
ALTER TABLE api_v2_fulfillment_reviews ADD CHECK(reason IN (
 'PAYMENT_REVIEW','TERMS_MISMATCH','INVALID_DELIVERY','UNKNOWN_OUTCOME','CONFLICTING_RESULT',
 'REFERENCE_REUSED','DUPLICATE_ENTITLEMENT'
));

CREATE TABLE api_v2_wallet_snapshot_bindings (
 snapshot_id uuid PRIMARY KEY REFERENCES supplier_balance_snapshots(id),
 credential_fingerprint text NOT NULL CHECK(credential_fingerprint ~ '^[a-f0-9]{64}$')
);
-- Only the independent wallet reconciliation role may record debit coverage.
CREATE TABLE api_v2_supplier_wallet_coverage (
 purchase_id uuid PRIMARY KEY REFERENCES api_v2_supplier_funding_reservations(purchase_id),
 snapshot_id uuid NOT NULL REFERENCES api_v2_wallet_snapshot_bindings(snapshot_id),
 provider_reference_hash text NOT NULL CHECK(provider_reference_hash ~ '^[a-f0-9]{64}$'),
 evidence_hash text NOT NULL CHECK(evidence_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION api_v2_validate_wallet_coverage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM api_v2_supplier_funding_reservations r
   JOIN api_v2_supplier_purchases p ON p.id=r.purchase_id
   JOIN api_v2_purchase_dispatch_fences f ON f.purchase_id=r.purchase_id AND f.mode='LIVE'
   JOIN api_v2_wallet_snapshot_bindings b ON b.snapshot_id=NEW.snapshot_id
     AND b.credential_fingerprint=f.credential_fingerprint
   JOIN supplier_balance_snapshots s ON s.id=b.snapshot_id AND s.source=upper(r.supplier_id)
   WHERE r.purchase_id=NEW.purchase_id AND r.state='SETTLED' AND p.state='CONFIRMED'
     AND p.provider_reference_hash=NEW.provider_reference_hash
     AND s.checked_at BETWEEN r.updated_at AND NEW.created_at
 ) THEN RAISE EXCEPTION 'API_V2_WALLET_COVERAGE_INVALID'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER api_v2_wallet_coverage_binding BEFORE INSERT ON api_v2_supplier_wallet_coverage
 FOR EACH ROW EXECUTE FUNCTION api_v2_validate_wallet_coverage();
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY[
   'api_v2_entitlement_claims','api_v2_supplier_wallet_coverage','api_v2_wallet_snapshot_bindings'
 ] LOOP
   EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
   EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
   EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION api_v2_guard_checkout_intent()',t||'_immutable',t);
   IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon',t); END IF;
   IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated',t); END IF;
 END LOOP;
END $$;
COMMIT;
