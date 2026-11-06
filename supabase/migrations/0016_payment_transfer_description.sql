BEGIN;
-- Preserve the provider's bank-prefixed transfer text separately from the order code.
ALTER TABLE payment_intents ADD COLUMN transfer_description text
  CHECK (transfer_description IS NULL OR char_length(transfer_description) BETWEEN 1 AND 100);
COMMIT;
