BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
CREATE TABLE api_v2_historical_purchase_recovery_approvals (
 order_id uuid NOT NULL REFERENCES orders(id),
 source text NOT NULL CHECK(source IN ('ESCROW','SUPPLIER_HISTORY')),
 approved_by text NOT NULL CHECK(length(btrim(approved_by)) BETWEEN 1 AND 200),
 evidence_fingerprint text NOT NULL CHECK(evidence_fingerprint ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz NOT NULL,
 PRIMARY KEY(order_id,source,evidence_fingerprint)
);
ALTER TABLE api_v2_historical_purchase_recovery_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api_v2_historical_purchase_recovery_approvals FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
   REVOKE ALL ON api_v2_historical_purchase_recovery_approvals FROM anon;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
   REVOKE ALL ON api_v2_historical_purchase_recovery_approvals FROM authenticated;
 END IF;
END $$;
COMMIT;
