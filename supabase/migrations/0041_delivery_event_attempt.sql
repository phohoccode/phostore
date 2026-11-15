BEGIN;
-- Link future delivery events to the existing authoritative attempt/channel.
-- Historical append-only rows remain untouched; no guessed channel backfill.
ALTER TABLE purchase_events ADD COLUMN delivery_attempt_id uuid
  REFERENCES delivery_attempts(id) ON DELETE RESTRICT;
CREATE INDEX purchase_events_delivery_attempt_idx ON purchase_events(delivery_attempt_id)
  WHERE delivery_attempt_id IS NOT NULL;
COMMIT;
