BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- Apply with checkout writers quiesced. ALTER SEQUENCE RESTART is transactional
-- (setval is not), preserves an already-ahead sequence, and never rewrites codes.
LOCK TABLE payments, payment_intents IN ACCESS EXCLUSIVE MODE;
DO $$ DECLARE next_code numeric; BEGIN
  SELECT GREATEST(
    (SELECT last_value::numeric + CASE WHEN is_called THEN 1 ELSE 0 END FROM payos_order_code_seq),
    COALESCE((SELECT max(order_code)::numeric + 1 FROM payment_intents),1000000000),
    COALESCE((SELECT max(payos_order_code)::numeric + 1 FROM payments),1000000000)
  ) INTO next_code;
  IF next_code > 9007199254740991 THEN RAISE EXCEPTION 'PAYOS_ORDER_CODE_EXHAUSTED'; END IF;
  EXECUTE format('ALTER SEQUENCE payos_order_code_seq RESTART WITH %s NO CYCLE',next_code);
END $$;

ALTER TABLE payment_intents
  ADD COLUMN merchant_fingerprint text CHECK(merchant_fingerprint ~ '^[a-f0-9]{64}$'),
  ADD COLUMN create_outcome text NOT NULL DEFAULT 'LEGACY' CHECK(create_outcome IN
    ('LEGACY','RESERVED','LINK_CREATED','UNKNOWN','ALREADY_EXISTS','REJECTED','NEEDS_MANUAL_RECONCILIATION')),
  ADD COLUMN reconcile_attempts integer NOT NULL DEFAULT 0 CHECK(reconcile_attempts BETWEEN 0 AND 3),
  ADD COLUMN reconcile_after timestamptz,
  ADD COLUMN reconcile_lease_until timestamptz;

ALTER TABLE payment_event_inbox
  ADD COLUMN link_amount bigint CHECK(link_amount IS NULL OR link_amount >= 0),
  ADD COLUMN remote_description text,
  ADD COLUMN remote_created_at timestamptz;

-- Preserve historical rows; reject future unsafe numbers and crossed bindings.
ALTER TABLE payment_intents ADD CONSTRAINT payment_intents_order_code_safe
  CHECK(order_code > 0 AND order_code <= 9007199254740991) NOT VALID;
ALTER TABLE payments ADD CONSTRAINT payments_payos_order_code_safe
  CHECK(payos_order_code IS NULL OR (payos_order_code > 0 AND payos_order_code <= 9007199254740991)) NOT VALID;
ALTER TABLE payments ADD CONSTRAINT payments_intent_binding_key UNIQUE(id,order_id,payos_order_code);
ALTER TABLE payment_intents ADD CONSTRAINT payment_intent_binding_fk
  FOREIGN KEY(payment_id,order_id,order_code) REFERENCES payments(id,order_id,payos_order_code) NOT VALID;

CREATE TABLE payos_code_authority (
  mode text PRIMARY KEY CHECK(mode IN ('TEST','LIVE')),
  merchant_fingerprint text NOT NULL CHECK(merchant_fingerprint ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE payos_code_authority ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON payos_code_authority FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON payos_code_authority FROM anon; END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON payos_code_authority FROM authenticated; END IF;
END $$;

-- Wrap the EXISTING sequence. This is not a second allocator or MAX()+1 path.
CREATE FUNCTION reserve_payos_order_code(merchant text, runtime_mode text)
RETURNS bigint LANGUAGE plpgsql AS $$ DECLARE bound text; BEGIN
  IF merchant IS NULL OR merchant !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'PAYOS_MERCHANT_BINDING_REQUIRED'; END IF;
  INSERT INTO payos_code_authority(mode,merchant_fingerprint) VALUES(runtime_mode,merchant) ON CONFLICT DO NOTHING;
  SELECT merchant_fingerprint INTO bound FROM payos_code_authority WHERE mode=runtime_mode;
  IF bound IS DISTINCT FROM merchant THEN RAISE EXCEPTION 'PAYOS_MERCHANT_AUTHORITY_MISMATCH'; END IF;
  RETURN nextval('payos_order_code_seq');
END $$;
REVOKE ALL ON FUNCTION reserve_payos_order_code(text,text) FROM PUBLIC;

CREATE FUNCTION guard_payos_binding() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TG_TABLE_NAME='payment_intents' THEN
    IF NEW.merchant_fingerprint IS DISTINCT FROM OLD.merchant_fingerprint THEN RAISE EXCEPTION 'PAYOS_MERCHANT_BINDING_IMMUTABLE'; END IF;
  ELSE
    IF EXISTS(SELECT 1 FROM payment_intents WHERE payment_id=OLD.id) AND
      (ROW(NEW.order_id,NEW.provider,NEW.payos_order_code,NEW.amount_vnd,NEW.currency) IS DISTINCT FROM
       ROW(OLD.order_id,OLD.provider,OLD.payos_order_code,OLD.amount_vnd,OLD.currency) OR
       (OLD.payos_payment_link_id IS NOT NULL AND NEW.payos_payment_link_id IS DISTINCT FROM OLD.payos_payment_link_id))
    THEN RAISE EXCEPTION 'PAYOS_PAYMENT_BINDING_IMMUTABLE'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payment_intents_payos_binding BEFORE UPDATE ON payment_intents FOR EACH ROW EXECUTE FUNCTION guard_payos_binding();
CREATE TRIGGER payments_payos_binding BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION guard_payos_binding();
COMMIT;
