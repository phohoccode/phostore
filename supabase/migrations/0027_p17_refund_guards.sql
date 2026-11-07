BEGIN;

-- Match the service transitions: a pending external refund cannot be canceled.
CREATE OR REPLACE FUNCTION guard_p17_refund_request() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.order_id IS DISTINCT FROM NEW.order_id OR OLD.owner_telegram_snapshot IS DISTINCT FROM NEW.owner_telegram_snapshot
     OR OLD.amount_vnd IS DISTINCT FROM NEW.amount_vnd OR OLD.currency IS DISTINCT FROM NEW.currency THEN
    RAISE EXCEPTION 'P17_REFUND_SNAPSHOT_IMMUTABLE';
  END IF;
  IF NEW.status <> OLD.status AND NOT (
    (OLD.status='REQUESTED' AND NEW.status IN ('REVIEW','REJECTED')) OR
    (OLD.status='REVIEW' AND NEW.status IN ('PENDING_CONFIRMATION','REJECTED')) OR
    (OLD.status='PENDING_CONFIRMATION' AND NEW.status='REFUNDED')
  ) THEN RAISE EXCEPTION 'P17_ILLEGAL_REFUND_TRANSITION'; END IF;
  IF NEW.status='PENDING_CONFIRMATION' AND (
    NULLIF(btrim(NEW.evidence_reference),'') IS NULL OR
    NEW.evidence_hash IS NULL OR NEW.evidence_hash !~ '^[a-fA-F0-9]{64}$'
  ) THEN RAISE EXCEPTION 'P17_REFUND_EVIDENCE_REQUIRED'; END IF;
  IF NEW.status='REFUNDED' AND (NEW.verified_by IS NULL OR NEW.verified_at IS NULL OR NEW.evidence_hash IS NULL) THEN
    RAISE EXCEPTION 'P17_REFUND_EVIDENCE_REQUIRED';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION guard_p17_order_resolution() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.order_resolution_state='REFUNDED' OR NEW.refund_state='REFUNDED') AND NEW.fulfillment_state='DELIVERED' THEN
    RAISE EXCEPTION 'P17_REFUNDED_DELIVERED_CONFLICT';
  END IF;
  RETURN NEW;
END $$;

COMMIT;
