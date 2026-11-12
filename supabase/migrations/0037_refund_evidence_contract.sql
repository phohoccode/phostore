BEGIN;

-- Forward-only refund evidence fields. These describe an operator-recorded
-- transfer; they never by themselves authorize the terminal REFUNDED state.
ALTER TABLE refund_requests
  ADD COLUMN IF NOT EXISTS rejection_reason text,
  ADD COLUMN IF NOT EXISTS manual_refund_amount_vnd bigint,
  ADD COLUMN IF NOT EXISTS manual_refund_method text,
  ADD COLUMN IF NOT EXISTS manual_refund_transferred_at timestamptz,
  ADD COLUMN IF NOT EXISTS manual_refund_notes text,
  ADD COLUMN IF NOT EXISTS manual_refund_confirmed boolean NOT NULL DEFAULT false;

ALTER TABLE refund_requests
  DROP CONSTRAINT IF EXISTS refund_requests_manual_evidence_check;
ALTER TABLE refund_requests
  ADD CONSTRAINT refund_requests_manual_evidence_check CHECK (
    manual_refund_amount_vnd IS NULL OR
    (manual_refund_amount_vnd > 0 AND manual_refund_amount_vnd <= 9007199254740991 AND
     manual_refund_method IS NOT DISTINCT FROM 'BANK_TRANSFER' AND manual_refund_transferred_at IS NOT NULL AND
     manual_refund_amount_vnd = amount_vnd AND
     NULLIF(btrim(manual_refund_notes), '') IS NOT NULL AND manual_refund_confirmed = true)
  );

ALTER TABLE refund_requests
  DROP CONSTRAINT IF EXISTS refund_requests_rejection_reason_check;
ALTER TABLE refund_requests
  ADD CONSTRAINT refund_requests_rejection_reason_check CHECK (
    status <> 'REJECTED' OR NULLIF(btrim(rejection_reason), '') IS NOT NULL
  ) NOT VALID;

-- Duplicate historical references deliberately abort deployment; do not rewrite
-- history to make this index pass. Review duplicates before applying.
CREATE UNIQUE INDEX IF NOT EXISTS refund_requests_evidence_reference_uidx
  ON refund_requests (lower(btrim(evidence_reference)))
  WHERE evidence_reference IS NOT NULL;

CREATE OR REPLACE FUNCTION guard_refund_evidence_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('PENDING_CONFIRMATION','REFUNDED','REJECTED') AND
    ROW(OLD.evidence_reference,OLD.evidence_hash,OLD.rejection_reason)
    IS DISTINCT FROM
    ROW(NEW.evidence_reference,NEW.evidence_hash,NEW.rejection_reason)
  THEN RAISE EXCEPTION 'REFUND_EVIDENCE_IMMUTABLE'; END IF;
  IF (OLD.manual_refund_amount_vnd IS NOT NULL OR OLD.status IN ('REFUNDED','REJECTED')) AND
    ROW(OLD.manual_refund_amount_vnd,OLD.manual_refund_method,OLD.manual_refund_transferred_at,OLD.manual_refund_notes,OLD.manual_refund_confirmed)
    IS DISTINCT FROM ROW(NEW.manual_refund_amount_vnd,NEW.manual_refund_method,NEW.manual_refund_transferred_at,NEW.manual_refund_notes,NEW.manual_refund_confirmed)
  THEN RAISE EXCEPTION 'REFUND_EVIDENCE_IMMUTABLE'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS refund_evidence_immutable ON refund_requests;
CREATE TRIGGER refund_evidence_immutable BEFORE UPDATE ON refund_requests
  FOR EACH ROW EXECUTE FUNCTION guard_refund_evidence_immutable();

COMMIT;
