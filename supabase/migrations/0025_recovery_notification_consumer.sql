-- Forward-only recovery notification consumer fields and terminal states.
ALTER TABLE recovery_notifications
  ADD COLUMN telegram_message_id text,
  ADD COLUMN recipient_telegram_snapshot text,
  ADD COLUMN dispatch_started_at timestamptz;

ALTER TABLE recovery_notifications
  DROP CONSTRAINT IF EXISTS recovery_notifications_state_check;

ALTER TABLE recovery_notifications
  ADD CONSTRAINT recovery_notifications_state_check
  CHECK (state IN ('PENDING','SENDING','SENT','FAILED','UNKNOWN'));

CREATE INDEX recovery_notifications_pending_idx
  ON recovery_notifications (next_attempt_at, created_at, id)
  WHERE state='PENDING';

CREATE OR REPLACE FUNCTION audit_recovery_notification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' OR NEW.state IS DISTINCT FROM OLD.state THEN
    INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
    VALUES('RECOVERY_NOTIFICATION_STATE','order',NEW.order_id,
      jsonb_build_object('notificationId',NEW.id,'state',NEW.state,'attempt',NEW.attempts,
        'failureCode',NEW.last_error_code));
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS recovery_notification_audit ON recovery_notifications;
CREATE TRIGGER recovery_notification_audit AFTER INSERT OR UPDATE ON recovery_notifications
  FOR EACH ROW EXECUTE FUNCTION audit_recovery_notification();

-- Old Bot callbacks could reset a lost response to PENDING. Preserve uncertainty.
UPDATE recovery_notifications SET state='UNKNOWN',last_error_code='LEGACY_SEND_UNCERTAIN',
  lease_token=NULL,lease_expires_at=NULL
  WHERE state='SENDING' OR (state='PENDING' AND attempts>0);
