BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

ALTER TABLE wallet_topups DROP CONSTRAINT wallet_topups_idempotency_key_key;
ALTER TABLE wallet_topups ADD UNIQUE(customer_id,idempotency_key);
ALTER TABLE wallet_topups ADD COLUMN reconcile_after timestamptz NOT NULL DEFAULT now();
CREATE INDEX wallet_topups_reconcile_due_idx ON wallet_topups(mode,reconcile_after,id)
  WHERE status IN ('PENDING','EXPIRED','RECONCILIATION_REQUIRED');

ALTER TABLE wallet_ledger_entries ADD CONSTRAINT wallet_ledger_consistent_movement CHECK (
   balance_before_vnd<=9007199254740991 AND balance_after_vnd<=9007199254740991
   AND (
     (direction='DEBIT' AND source_type='ORDER' AND operation_type='WALLET_PAYMENT'
       AND balance_before_vnd-balance_after_vnd=amount_vnd)
     OR (direction='CREDIT' AND ((source_type='WALLET_TOPUP' AND operation_type='TOPUP_CREDIT')
       OR (source_type='WALLET_REFUND' AND operation_type='WALLET_REFUND'))
       AND balance_after_vnd-balance_before_vnd=amount_vnd)
   )
);

CREATE OR REPLACE FUNCTION reserve_payos_order_code(merchant text, runtime_mode text)
RETURNS bigint
LANGUAGE plpgsql
AS $$
DECLARE
  bound text;
  random_function text;
  entropy bytea;
  raw numeric;
  candidate numeric;
  attempts integer := 0;
  span constant numeric := 8000000000000000;
  limit_value constant numeric := 72057594037927936 - mod(72057594037927936, span);
BEGIN
  IF merchant IS NULL OR merchant !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'PAYOS_MERCHANT_BINDING_REQUIRED';
  END IF;
  IF runtime_mode IS NULL OR runtime_mode NOT IN ('TEST','LIVE') THEN
    RAISE EXCEPTION 'PAYOS_RUNTIME_MODE_INVALID';
  END IF;
  SELECT format('%I.gen_random_bytes', n.nspname) INTO random_function
    FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n ON n.oid=e.extnamespace
    WHERE e.extname='pgcrypto';
  IF random_function IS NULL THEN
    RAISE EXCEPTION 'PAYOS_CRYPTO_EXTENSION_REQUIRED' USING ERRCODE='42883';
  END IF;
  INSERT INTO payos_code_authority(mode, merchant_fingerprint)
    VALUES(runtime_mode, merchant) ON CONFLICT DO NOTHING;
  SELECT merchant_fingerprint INTO bound FROM payos_code_authority WHERE mode=runtime_mode;
  IF bound IS DISTINCT FROM merchant THEN
    RAISE EXCEPTION 'PAYOS_MERCHANT_AUTHORITY_MISMATCH';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('payos-random-code:' || merchant, 0));
  LOOP
    attempts := attempts + 1;
    IF attempts > 32 THEN
      RAISE EXCEPTION 'PAYOS_ORDER_CODE_COLLISION_EXHAUSTED';
    END IF;
    EXECUTE format('SELECT %s(7)', random_function) INTO entropy;
    raw := ('x' || encode(entropy, 'hex'))::bit(56)::bigint;
    CONTINUE WHEN raw >= limit_value;
    candidate := 1000000000000 + mod(raw, span);
    IF NOT EXISTS (SELECT 1 FROM payment_intents WHERE order_code=candidate)
       AND NOT EXISTS (SELECT 1 FROM payments WHERE payos_order_code=candidate)
       AND NOT EXISTS (SELECT 1 FROM wallet_topups WHERE payos_order_code=candidate) THEN
      RETURN candidate::bigint;
    END IF;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION reserve_payos_order_code(text,text) FROM PUBLIC;

COMMIT;
