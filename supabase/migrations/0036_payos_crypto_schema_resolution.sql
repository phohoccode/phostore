BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- Preserve SECURITY INVOKER, merchant authority, advisory locking and UNIQUE
-- fences. pgcrypto may live in public (Docker) or extensions (Supabase).
-- Resolve its installed namespace rather than depending on the caller's path.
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
       AND NOT EXISTS (SELECT 1 FROM payments WHERE payos_order_code=candidate) THEN
      RETURN candidate::bigint;
    END IF;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION reserve_payos_order_code(text,text) FROM PUBLIC;
COMMIT;
