-- Requires phase06, phase13, phase14 and the shared discount schema (0060).
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

ALTER TABLE api_v2_checkout_intents
  ADD COLUMN IF NOT EXISTS discount_snapshot jsonb,
  DROP CONSTRAINT IF EXISTS api_v2_checkout_intents_total_vnd_check;
ALTER TABLE api_v2_checkout_intents
  ADD CONSTRAINT api_v2_checkout_intents_amounts_check CHECK(
    total_vnd BETWEEN 1 AND 9007199254740991 AND (
      (discount_snapshot IS NULL AND total_vnd=unit_price_vnd*quantity) OR
      COALESCE((jsonb_typeof(discount_snapshot)='object'
       AND discount_snapshot ?& ARRAY['codeId','code','type','value','revision','subtotalVnd','discountVnd','totalVnd']
       AND (discount_snapshot->>'subtotalVnd')::bigint=unit_price_vnd*quantity
       AND (discount_snapshot->>'discountVnd')::bigint>0
       AND (discount_snapshot->>'totalVnd')::bigint=total_vnd
       AND total_vnd=unit_price_vnd*quantity-(discount_snapshot->>'discountVnd')::bigint),false)
    )
  );

CREATE TABLE api_v2_checkout_discount_rate_limits (
  customer_id uuid PRIMARY KEY,
  bucket_start timestamptz NOT NULL,
  request_count integer NOT NULL CHECK(request_count BETWEEN 1 AND 21)
);

CREATE TABLE api_v2_checkout_discount_reservations (
  intent_id uuid PRIMARY KEY REFERENCES api_v2_checkout_intents(id),
  code_id uuid NOT NULL REFERENCES discount_codes(id),
  customer_id uuid NOT NULL,
  snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object'),
  state text NOT NULL DEFAULT 'RESERVED' CHECK(state IN ('RESERVED','REDEEMED','RELEASED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX api_v2_checkout_discount_usage_idx
  ON api_v2_checkout_discount_reservations(code_id,state,customer_id);

CREATE FUNCTION api_v2_sync_checkout_discount() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status='PAID' THEN
    UPDATE api_v2_checkout_discount_reservations
      SET state='REDEEMED',updated_at=now()
      WHERE intent_id=NEW.checkout_intent_id AND state='RESERVED';
  ELSIF NEW.cancellation_state='CONFIRMED' OR EXISTS (
    SELECT 1 FROM api_v2_payment_dispatches d
    WHERE d.payment_id=NEW.id AND d.operation='CREATE_LINK'
      AND d.state='REVIEW' AND d.last_error='create-rejected'
  ) OR (
    NEW.status='PAYMENT_REVIEW' AND NEW.expires_at<=clock_timestamp()
    AND NEW.provider_link_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM api_v2_payment_dispatches d
                    WHERE d.payment_id=NEW.id AND d.operation='CREATE_LINK')
    AND NOT EXISTS (SELECT 1 FROM api_v2_payment_inbox e
                    WHERE e.order_code=NEW.order_code AND e.remote_status='PAID')
  ) THEN
    UPDATE api_v2_checkout_discount_reservations
      SET state='RELEASED',updated_at=now()
      WHERE intent_id=NEW.checkout_intent_id AND state='RESERVED';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER api_v2_checkout_discount_sync
  AFTER UPDATE OF status,cancellation_state ON api_v2_payments
  FOR EACH ROW EXECUTE FUNCTION api_v2_sync_checkout_discount();
CREATE FUNCTION api_v2_guard_checkout_discount() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d discount_codes%ROWTYPE; i api_v2_checkout_intents%ROWTYPE;
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'API_V2_DISCOUNT_RESERVATION_IMMUTABLE'; END IF;
  IF TG_OP='UPDATE' THEN
    IF ROW(NEW.intent_id,NEW.code_id,NEW.customer_id,NEW.snapshot,NEW.created_at)
       IS DISTINCT FROM ROW(OLD.intent_id,OLD.code_id,OLD.customer_id,OLD.snapshot,OLD.created_at)
       OR OLD.state<>'RESERVED' OR NEW.state NOT IN ('REDEEMED','RELEASED')
    THEN RAISE EXCEPTION 'API_V2_DISCOUNT_RESERVATION_IMMUTABLE'; END IF;
    IF NOT EXISTS (
      SELECT 1 FROM api_v2_payments p
      WHERE p.checkout_intent_id=NEW.intent_id AND p.customer_id=NEW.customer_id
        AND (
          (NEW.state='REDEEMED' AND p.status='PAID') OR
          (NEW.state='RELEASED' AND (p.cancellation_state='CONFIRMED' OR EXISTS (
            SELECT 1 FROM api_v2_payment_dispatches d
            WHERE d.payment_id=p.id AND d.operation='CREATE_LINK'
              AND d.state='REVIEW' AND d.last_error='create-rejected'
          ) OR (
            p.status='PAYMENT_REVIEW' AND p.expires_at<=clock_timestamp() AND p.provider_link_id IS NULL
            AND NOT EXISTS (SELECT 1 FROM api_v2_payment_dispatches d
                            WHERE d.payment_id=p.id AND d.operation='CREATE_LINK')
            AND NOT EXISTS (SELECT 1 FROM api_v2_payment_inbox e
                            WHERE e.order_code=p.order_code AND e.remote_status='PAID')
          )))
        )
    ) THEN RAISE EXCEPTION 'API_V2_DISCOUNT_PAYMENT_UNVERIFIED'; END IF;
    RETURN NEW;
  END IF;
  SELECT * INTO d FROM discount_codes WHERE id=NEW.code_id FOR UPDATE;
  SELECT * INTO i FROM api_v2_checkout_intents WHERE id=NEW.intent_id;
  IF d.id IS NULL OR NOT d.is_active OR d.starts_at>clock_timestamp()
     OR d.expires_at<=clock_timestamp() OR NEW.state<>'RESERVED'
     OR i.customer_id IS DISTINCT FROM NEW.customer_id
     OR i.discount_snapshot IS NULL OR i.discount_snapshot->>'codeId' IS DISTINCT FROM NEW.code_id::text
     OR NEW.snapshot IS DISTINCT FROM i.discount_snapshot
     OR i.discount_snapshot->>'code' IS DISTINCT FROM d.code
     OR i.discount_snapshot->>'type' IS DISTINCT FROM d.discount_type
     OR (i.discount_snapshot->>'value')::bigint IS DISTINCT FROM d.discount_value
     OR (i.discount_snapshot->>'revision')::integer IS DISTINCT FROM d.revision
     OR NOT EXISTS (SELECT 1 FROM api_v2_payments p
       WHERE p.checkout_intent_id=i.id AND p.customer_id=NEW.customer_id
         AND p.amount_vnd=i.total_vnd AND p.status='RESERVED' AND p.cancellation_state='NONE')
  THEN RAISE EXCEPTION 'API_V2_DISCOUNT_RESERVATION_MISMATCH'; END IF;
  IF d.total_usage_limit IS NOT NULL AND
     (SELECT count(*) FROM discount_reservations r WHERE r.code_id=d.id AND r.state IN ('RESERVED','REDEEMED'))
     +(SELECT count(*) FROM api_v2_checkout_discount_reservations r WHERE r.code_id=d.id AND r.state IN ('RESERVED','REDEEMED'))
       >= d.total_usage_limit
  THEN RAISE EXCEPTION 'DISCOUNT_LIMIT_REACHED'; END IF;
  IF d.per_customer_limit IS NOT NULL AND
     (SELECT count(*) FROM discount_reservations r WHERE r.code_id=d.id AND r.customer_id=NEW.customer_id AND r.state IN ('RESERVED','REDEEMED'))
     +(SELECT count(*) FROM api_v2_checkout_discount_reservations r WHERE r.code_id=d.id AND r.customer_id=NEW.customer_id AND r.state IN ('RESERVED','REDEEMED'))
       >= d.per_customer_limit
  THEN RAISE EXCEPTION 'DISCOUNT_LIMIT_REACHED'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER api_v2_checkout_discount_guard
  BEFORE INSERT OR UPDATE OR DELETE ON api_v2_checkout_discount_reservations
  FOR EACH ROW EXECUTE FUNCTION api_v2_guard_checkout_discount();

CREATE FUNCTION api_v2_assert_payment_discount() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM api_v2_checkout_intents i
    WHERE i.id=NEW.checkout_intent_id AND i.customer_id=NEW.customer_id AND i.total_vnd=NEW.amount_vnd
      AND (i.discount_snapshot IS NULL OR EXISTS (
        SELECT 1 FROM api_v2_checkout_discount_reservations r
        WHERE r.intent_id=i.id AND r.customer_id=i.customer_id
          AND r.code_id::text=i.discount_snapshot->>'codeId'
          AND r.state='RESERVED' AND r.snapshot=i.discount_snapshot
      ))
  ) THEN RAISE EXCEPTION 'API_V2_PAYMENT_DISCOUNT_UNBOUND'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER api_v2_payment_discount_binding AFTER INSERT ON api_v2_payments
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION api_v2_assert_payment_discount();

-- The original reservation trigger locks the same code row before this one runs.
-- Keep the V1 insert contract and include reservations made by the V2 payment writer.
CREATE FUNCTION api_v2_guard_shared_discount_limit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE d discount_codes%ROWTYPE; used bigint; customer_used bigint;
BEGIN
  SELECT * INTO d FROM discount_codes WHERE id=NEW.code_id FOR UPDATE;
  SELECT count(*),count(*) FILTER(WHERE customer_id=NEW.customer_id)
    INTO used,customer_used
    FROM (
      SELECT customer_id FROM discount_reservations WHERE code_id=d.id AND state IN ('RESERVED','REDEEMED')
      UNION ALL
      SELECT customer_id FROM api_v2_checkout_discount_reservations
        WHERE code_id=d.id AND state IN ('RESERVED','REDEEMED')
    ) active;
  IF (d.total_usage_limit IS NOT NULL AND used>=d.total_usage_limit)
     OR (d.per_customer_limit IS NOT NULL AND customer_used>=d.per_customer_limit)
  THEN RAISE EXCEPTION 'DISCOUNT_LIMIT_REACHED'; END IF;
  RETURN NEW;
END $$;
DO $$ BEGIN
  EXECUTE format('ALTER FUNCTION %I.api_v2_guard_shared_discount_limit() SET search_path TO pg_catalog,%I,pg_temp',
    current_schema(),current_schema());
END $$;
REVOKE ALL ON FUNCTION api_v2_guard_shared_discount_limit() FROM PUBLIC;
CREATE TRIGGER zz_api_v2_shared_discount_limit BEFORE INSERT ON discount_reservations
  FOR EACH ROW EXECUTE FUNCTION api_v2_guard_shared_discount_limit();

CREATE FUNCTION api_v2_guard_shared_discount_rules() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE target uuid;
BEGIN
  IF TG_TABLE_NAME='discount_codes' THEN
    IF (to_jsonb(OLD)-ARRAY['is_active','visibility','revision','updated_at','updated_by'])
       IS NOT DISTINCT FROM (to_jsonb(NEW)-ARRAY['is_active','visibility','revision','updated_at','updated_by'])
    THEN RETURN NEW; END IF;
    target := OLD.id;
  ELSIF TG_OP='DELETE' THEN
    target := OLD.code_id;
  ELSE
    target := NEW.code_id;
  END IF;
  IF EXISTS (SELECT 1 FROM api_v2_checkout_discount_reservations WHERE code_id=target)
  THEN RAISE EXCEPTION 'DISCOUNT_RULES_LOCKED'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
DO $$ BEGIN
  EXECUTE format('ALTER FUNCTION %I.api_v2_guard_shared_discount_rules() SET search_path TO pg_catalog,%I,pg_temp',
    current_schema(),current_schema());
END $$;
REVOKE ALL ON FUNCTION api_v2_guard_shared_discount_rules() FROM PUBLIC;
CREATE TRIGGER zz_api_v2_shared_discount_rules BEFORE UPDATE ON discount_codes
  FOR EACH ROW EXECUTE FUNCTION api_v2_guard_shared_discount_rules();
CREATE TRIGGER zz_api_v2_shared_discount_scopes BEFORE INSERT OR DELETE ON discount_code_scopes
  FOR EACH ROW EXECUTE FUNCTION api_v2_guard_shared_discount_rules();

ALTER TABLE api_v2_checkout_discount_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_v2_checkout_discount_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api_v2_checkout_discount_reservations FROM PUBLIC;
REVOKE ALL ON api_v2_checkout_discount_rate_limits FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON api_v2_checkout_discount_reservations FROM anon; END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON api_v2_checkout_discount_reservations FROM authenticated; END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON api_v2_checkout_discount_rate_limits FROM anon; END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON api_v2_checkout_discount_rate_limits FROM authenticated; END IF;
END $$;
COMMIT;
