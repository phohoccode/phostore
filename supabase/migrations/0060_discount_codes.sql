BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE discount_codes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 code text NOT NULL UNIQUE CHECK(code ~ '^[A-Z0-9][A-Z0-9_-]{2,31}$'),
 discount_type text NOT NULL CHECK(discount_type IN ('PERCENT','FIXED_VND')),
 discount_value bigint NOT NULL CHECK(discount_value BETWEEN 1 AND 9007199254740991),
 max_discount_vnd bigint CHECK(max_discount_vnd BETWEEN 1 AND 9007199254740991),
 min_order_vnd bigint NOT NULL DEFAULT 0 CHECK(min_order_vnd BETWEEN 0 AND 9007199254740991),
 starts_at timestamptz NOT NULL, expires_at timestamptz,
 is_active boolean NOT NULL DEFAULT false,
 visibility text NOT NULL DEFAULT 'PRIVATE' CHECK(visibility IN ('PUBLIC','PRIVATE')),
 scope text NOT NULL DEFAULT 'ALL' CHECK(scope IN ('ALL','PRODUCTS','CATEGORIES')),
 total_usage_limit integer CHECK(total_usage_limit>0),
 per_customer_limit integer CHECK(per_customer_limit>0),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 created_by uuid NOT NULL REFERENCES admin_users(id), updated_by uuid NOT NULL REFERENCES admin_users(id),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(discount_type<>'PERCENT' OR discount_value<=100),
 CHECK(discount_type='PERCENT' OR max_discount_vnd IS NULL),
 CHECK(expires_at IS NULL OR expires_at>starts_at)
);
CREATE UNIQUE INDEX discount_codes_case_unique ON discount_codes(lower(code));
CREATE INDEX discount_codes_public_idx ON discount_codes(starts_at,expires_at) WHERE is_active AND visibility='PUBLIC';
CREATE TABLE discount_code_scopes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 code_id uuid NOT NULL REFERENCES discount_codes(id) ON DELETE RESTRICT,
 product_id uuid REFERENCES store_products(id) ON DELETE RESTRICT,
 category_id uuid REFERENCES categories(id) ON DELETE RESTRICT,
 CHECK((product_id IS NULL)<>(category_id IS NULL)),
 UNIQUE(code_id,product_id), UNIQUE(code_id,category_id)
);
CREATE TABLE discount_reservations (
 order_id uuid PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
 code_id uuid NOT NULL REFERENCES discount_codes(id) ON DELETE RESTRICT,
 customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
 state text NOT NULL DEFAULT 'RESERVED' CHECK(state IN ('RESERVED','REDEEMED','RELEASED')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX discount_usage_idx ON discount_reservations(code_id,state,customer_id);
CREATE FUNCTION guard_discount_rules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM discount_reservations WHERE code_id=OLD.id) AND
 ROW(NEW.code,NEW.discount_type,NEW.discount_value,NEW.max_discount_vnd,NEW.min_order_vnd,NEW.starts_at,NEW.expires_at,NEW.scope,NEW.total_usage_limit,NEW.per_customer_limit)
 IS DISTINCT FROM ROW(OLD.code,OLD.discount_type,OLD.discount_value,OLD.max_discount_vnd,OLD.min_order_vnd,OLD.starts_at,OLD.expires_at,OLD.scope,OLD.total_usage_limit,OLD.per_customer_limit)
 THEN RAISE EXCEPTION 'DISCOUNT_RULES_LOCKED'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER discount_rules_guard BEFORE UPDATE ON discount_codes FOR EACH ROW EXECUTE FUNCTION guard_discount_rules();
CREATE FUNCTION guard_discount_scope() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid; mode text;
BEGIN
 target=CASE WHEN TG_OP='DELETE' THEN OLD.code_id ELSE NEW.code_id END;
 SELECT scope INTO mode FROM discount_codes WHERE id=target FOR UPDATE;
 IF EXISTS(SELECT 1 FROM discount_reservations WHERE code_id=target) THEN RAISE EXCEPTION 'DISCOUNT_RULES_LOCKED'; END IF;
 IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'DISCOUNT_SCOPE_IMMUTABLE'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF (mode='ALL' OR (mode='PRODUCTS' AND NEW.product_id IS NULL) OR (mode='CATEGORIES' AND NEW.category_id IS NULL)) THEN RAISE EXCEPTION 'DISCOUNT_SCOPE_INVALID'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER discount_scope_guard BEFORE INSERT OR UPDATE OR DELETE ON discount_code_scopes FOR EACH ROW EXECUTE FUNCTION guard_discount_scope();
CREATE TABLE discount_rate_limits (
 customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
 bucket_start timestamptz NOT NULL, request_count integer NOT NULL CHECK(request_count>0),
 PRIMARY KEY(customer_id,bucket_start)
);

ALTER TABLE orders ADD COLUMN discount_snapshot jsonb;
ALTER TABLE orders DROP CONSTRAINT p04_order_complete;
ALTER TABLE orders ADD CONSTRAINT p04_order_complete CHECK(payment_mode IS NULL OR (
 product_title_snapshot IS NOT NULL AND product_version_snapshot IS NOT NULL AND product_version_snapshot>0
 AND effective_sellable_snapshot IS NOT NULL AND effective_sellable_snapshot=true
 AND owner_telegram_snapshot IS NOT NULL AND total_snapshot_vnd IS NOT NULL
 AND total_snapshot_vnd=sale_price_snapshot_vnd::numeric*quantity-COALESCE((discount_snapshot->>'discountVnd')::bigint,0)
 AND payment_expires_at IS NOT NULL AND payment_expires_at>created_at
 AND sales_channel IS NOT NULL AND payment_provider='PAYOS' AND payment_currency='VND'
 AND ((payment_mode='TEST' AND sales_channel='TELEGRAM_QR') OR (payment_mode='LIVE' AND sales_channel IN ('TELEGRAM_QR','WEBSITE')))
));
CREATE FUNCTION guard_discount_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.discount_snapshot IS DISTINCT FROM OLD.discount_snapshot THEN
  RAISE EXCEPTION 'DISCOUNT_SNAPSHOT_IMMUTABLE';
 END IF;
 IF NEW.discount_snapshot IS NOT NULL AND NOT COALESCE(
  jsonb_typeof(NEW.discount_snapshot)='object'
  AND NEW.discount_snapshot ?& ARRAY['codeId','code','type','value','revision','subtotalVnd','discountVnd','totalVnd']
  AND NEW.discount_snapshot->>'code' ~ '^[A-Z0-9][A-Z0-9_-]{2,31}$'
  AND NEW.discount_snapshot->>'type' IN ('PERCENT','FIXED_VND')
  AND (NEW.discount_snapshot->>'discountVnd')::bigint>0
  AND (NEW.discount_snapshot->>'subtotalVnd')::numeric=NEW.sale_price_snapshot_vnd::numeric*NEW.quantity
  AND (NEW.discount_snapshot->>'totalVnd')::bigint=NEW.total_snapshot_vnd
  AND NEW.sales_channel='WEBSITE',false) THEN RAISE EXCEPTION 'INVALID_DISCOUNT_SNAPSHOT'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER orders_discount_guard BEFORE INSERT OR UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION guard_discount_snapshot();
CREATE FUNCTION guard_discount_reservation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d discount_codes%ROWTYPE; o orders%ROWTYPE; used bigint; customer_used bigint;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF ROW(NEW.order_id,NEW.code_id,NEW.customer_id,NEW.created_at) IS DISTINCT FROM ROW(OLD.order_id,OLD.code_id,OLD.customer_id,OLD.created_at)
   OR (NEW.state<>OLD.state AND NOT(OLD.state='RESERVED' AND NEW.state IN ('REDEEMED','RELEASED')))
   THEN RAISE EXCEPTION 'DISCOUNT_RESERVATION_IMMUTABLE'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO d FROM discount_codes WHERE id=NEW.code_id FOR UPDATE;
 SELECT * INTO o FROM orders WHERE id=NEW.order_id;
 IF NEW.state<>'RESERVED' OR o.customer_id IS DISTINCT FROM NEW.customer_id OR o.discount_snapshot IS NULL
  OR o.discount_snapshot->>'codeId' IS DISTINCT FROM NEW.code_id::text
  OR o.discount_snapshot->>'code' IS DISTINCT FROM d.code
  OR o.discount_snapshot->>'type' IS DISTINCT FROM d.discount_type
  OR (o.discount_snapshot->>'revision')::integer IS DISTINCT FROM d.revision
 THEN RAISE EXCEPTION 'DISCOUNT_RESERVATION_MISMATCH'; END IF;
 SELECT count(*),count(*) FILTER(WHERE customer_id=NEW.customer_id) INTO used,customer_used FROM discount_reservations WHERE code_id=NEW.code_id AND state IN ('RESERVED','REDEEMED');
 IF (d.total_usage_limit IS NOT NULL AND used>=d.total_usage_limit) OR (d.per_customer_limit IS NOT NULL AND customer_used>=d.per_customer_limit) THEN RAISE EXCEPTION 'DISCOUNT_LIMIT_REACHED'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER discount_reservation_guard BEFORE INSERT OR UPDATE ON discount_reservations FOR EACH ROW EXECUTE FUNCTION guard_discount_reservation();

CREATE FUNCTION sync_discount_reservation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.superseded_by IS NOT NULL THEN RETURN NEW; END IF;
 IF NEW.status='PAID' THEN
  UPDATE discount_reservations SET state='REDEEMED',updated_at=now() WHERE order_id=NEW.order_id AND state='RESERVED';
 ELSIF NEW.status IN ('EXPIRED','FAILED') OR (NEW.status='CANCELED' AND EXISTS(
  SELECT 1 FROM orders WHERE id=NEW.order_id AND payment_expires_at<=now())) THEN
  UPDATE discount_reservations SET state='RELEASED',updated_at=now() WHERE order_id=NEW.order_id AND state='RESERVED';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER discount_intent_state AFTER UPDATE ON payment_intents FOR EACH ROW EXECUTE FUNCTION sync_discount_reservation();

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['discount_codes','discount_code_scopes','discount_reservations','discount_rate_limits'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon',t); END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated',t); END IF;
 END LOOP;
END $$;
COMMIT;
