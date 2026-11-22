BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

ALTER TABLE payment_intents DROP CONSTRAINT IF EXISTS payment_intents_create_outcome_check;
ALTER TABLE payment_intents ADD CONSTRAINT payment_intents_create_outcome_check
  CHECK(create_outcome IN ('LEGACY','RESERVED','LINK_CREATED','UNKNOWN','ALREADY_EXISTS','REJECTED','NEEDS_MANUAL_RECONCILIATION','WALLET_PAID'));

COMMIT;
