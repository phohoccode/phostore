BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- New payment codes come from PostgreSQL's CSPRNG.  The legacy sequence is
-- intentionally retained for historical compatibility but is no longer read.
CREATE OR REPLACE FUNCTION reserve_payos_order_code(merchant text, runtime_mode text)
RETURNS bigint
LANGUAGE plpgsql
AS $$
DECLARE
  bound text;
  raw numeric;
  candidate numeric;
  attempts integer := 0;
  span constant numeric := 8000000000000000; -- 1e12..9e15, below JS safe integer
  limit_value constant numeric := 72057594037927936 - mod(72057594037927936, span);
BEGIN
  IF merchant IS NULL OR merchant !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'PAYOS_MERCHANT_BINDING_REQUIRED';
  END IF;
  IF runtime_mode NOT IN ('TEST','LIVE') THEN
    RAISE EXCEPTION 'PAYOS_RUNTIME_MODE_INVALID';
  END IF;
  INSERT INTO payos_code_authority(mode, merchant_fingerprint)
    VALUES(runtime_mode, merchant) ON CONFLICT DO NOTHING;
  SELECT merchant_fingerprint INTO bound FROM payos_code_authority WHERE mode=runtime_mode;
  IF bound IS DISTINCT FROM merchant THEN
    RAISE EXCEPTION 'PAYOS_MERCHANT_AUTHORITY_MISMATCH';
  END IF;

  -- Serialize allocation for one merchant authority.  The subsequent payment
  -- insert runs in this transaction, so the check cannot race another writer
  -- using this function.  The UNIQUE indexes remain the final authority.
  PERFORM pg_advisory_xact_lock(hashtextextended('payos-random-code:' || merchant, 0));
  LOOP
    attempts := attempts + 1;
    raw := ('x' || encode(gen_random_bytes(7), 'hex'))::bit(56)::bigint;
    CONTINUE WHEN raw >= limit_value;
    candidate := 1000000000000 + mod(raw, span);
    IF NOT EXISTS (SELECT 1 FROM payment_intents WHERE order_code=candidate)
       AND NOT EXISTS (SELECT 1 FROM payments WHERE payos_order_code=candidate) THEN
      RETURN candidate::bigint;
    END IF;
    IF attempts >= 5 THEN
      RAISE EXCEPTION 'PAYOS_ORDER_CODE_COLLISION_EXHAUSTED';
    END IF;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION reserve_payos_order_code(text,text) FROM PUBLIC;
COMMIT;
