-- Native V2 recovery notification queue. Additive, DBA-applied only.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

ALTER TABLE api_v2_checkout_intents ADD COLUMN owner_telegram_snapshot text
  CHECK(owner_telegram_snapshot ~ '^[1-9][0-9]{0,15}$');

CREATE TABLE api_v2_recovery_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_type text NOT NULL CHECK(aggregate_type IN ('PAYMENT','PURCHASE','REFUND')),
  aggregate_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  recipient text NOT NULL CHECK(recipient ~ '^[1-9][0-9]{0,15}$'),
  event text NOT NULL CHECK(
    (aggregate_type='PAYMENT' AND event='PAYMENT_REVIEW') OR
    (aggregate_type='PURCHASE' AND event='PURCHASE_REVIEW') OR
    (aggregate_type='REFUND' AND event IN (
      'REFUND_REQUESTED','REFUND_REVIEW','REFUND_RECONCILE','REFUND_PENDING_CONFIRMATION',
      'REFUND_REJECTED','REFUND_REFUNDED'
    ))
  ),
  state text NOT NULL DEFAULT 'QUEUED' CHECK(state IN ('QUEUED','SENDING','SENT','FAILED','UNKNOWN')),
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_until timestamptz,
  dispatch_started_at timestamptz,
  telegram_message_id bigint CHECK(telegram_message_id>0),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK((lease_token IS NULL)=(lease_until IS NULL)),
  CHECK((state='SENDING')=(lease_token IS NOT NULL)),
  CHECK((state='SENT')=(telegram_message_id IS NOT NULL)),
  CHECK(state NOT IN ('SENT','UNKNOWN') OR dispatch_started_at IS NOT NULL),
  UNIQUE(aggregate_type,aggregate_id,event)
);
CREATE INDEX api_v2_recovery_notification_due_idx
  ON api_v2_recovery_notifications(state,available_at,created_at,id)
  WHERE state='QUEUED';
CREATE INDEX api_v2_recovery_notification_lease_idx
  ON api_v2_recovery_notifications(lease_until,id) WHERE state='SENDING';
CREATE FUNCTION api_v2_guard_recovery_notification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'API_V2_NOTIFICATION_IMMUTABLE'; END IF;
  IF ROW(NEW.id,NEW.aggregate_type,NEW.aggregate_id,NEW.customer_id,NEW.recipient,NEW.event,NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id,OLD.aggregate_type,OLD.aggregate_id,OLD.customer_id,OLD.recipient,OLD.event,OLD.created_at)
     OR NOT (
       (OLD.state='QUEUED' AND NEW.state='SENDING' AND NEW.attempts=OLD.attempts+1
         AND NEW.dispatch_started_at IS NULL)
       OR (OLD.state='SENDING' AND NEW.attempts=OLD.attempts AND (
         (NEW.state='SENDING' AND NEW.lease_token=OLD.lease_token AND NEW.lease_until=OLD.lease_until
           AND OLD.dispatch_started_at IS NULL AND NEW.dispatch_started_at IS NOT NULL)
         OR NEW.state='FAILED'
         OR (NEW.state='QUEUED' AND NEW.dispatch_started_at IS NULL
           AND (OLD.dispatch_started_at IS NULL OR NEW.last_error='TELEGRAM_429'))
         OR (NEW.state IN ('SENT','UNKNOWN') AND OLD.dispatch_started_at IS NOT NULL
           AND NEW.dispatch_started_at=OLD.dispatch_started_at)
       ))
     )
  THEN RAISE EXCEPTION 'API_V2_NOTIFICATION_ILLEGAL_TRANSITION'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER api_v2_recovery_notification_guard BEFORE UPDATE OR DELETE ON api_v2_recovery_notifications
  FOR EACH ROW EXECUTE FUNCTION api_v2_guard_recovery_notification();
ALTER TABLE api_v2_recovery_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api_v2_recovery_notifications FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON api_v2_recovery_notifications FROM anon;
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON api_v2_recovery_notifications FROM authenticated;
  END IF;
END $$;
COMMIT;
