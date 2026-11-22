BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
CREATE TABLE api_v2_checkout_purchase_inputs (
  intent_id uuid PRIMARY KEY REFERENCES api_v2_checkout_intents(id),
  sealed jsonb NOT NULL CHECK(jsonb_typeof(sealed)='object'
    AND sealed ?& ARRAY['ciphertext','nonce','authTag','keyVersion']
    AND octet_length(sealed::text)<=100000)
);
CREATE TRIGGER api_v2_checkout_inputs_immutable BEFORE UPDATE OR DELETE
  ON api_v2_checkout_purchase_inputs FOR EACH ROW EXECUTE FUNCTION api_v2_guard_checkout_intent();
ALTER TABLE api_v2_checkout_purchase_inputs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api_v2_checkout_purchase_inputs FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON api_v2_checkout_purchase_inputs FROM anon;
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON api_v2_checkout_purchase_inputs FROM authenticated;
  END IF;
END $$;
COMMIT;
