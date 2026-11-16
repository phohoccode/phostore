BEGIN;
-- Expand only. No legacy source, public catalog, customer order or entitlement is changed.
INSERT INTO suppliers(id,display_name,status,capabilities)
VALUES('canboso','CanBoSo','DISABLED','{"readOnly":true,"purchase":false,"pagination":false,"orderLookup":"orderCode","idempotency":"unverified","currency":"multi"}')
ON CONFLICT(id) DO NOTHING;

ALTER TABLE supplier_offers
  ADD COLUMN product_type text,
  ADD COLUMN title text,
  ADD COLUMN description text,
  ADD COLUMN price_amount numeric(38,18) CHECK(price_amount>=0),
  ADD COLUMN price_currency text CHECK(price_currency IN ('VND','USD')),
  ADD COLUMN stock_count integer CHECK(stock_count>=0),
  ADD COLUMN stock_status text NOT NULL DEFAULT 'UNKNOWN' CHECK(stock_status IN ('UNKNOWN','IN_STOCK','OUT_OF_STOCK')),
  ADD COLUMN metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(metadata)='object'),
  ADD COLUMN last_synced_at timestamptz;

-- P02 cannot publish or bind a CanBoSo offer, regardless of admin/config/DB status.
CREATE FUNCTION guard_canboso_read_only_offer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.supplier_id='canboso' AND
     (NEW.enabled OR NEW.store_product_id IS NOT NULL OR NEW.legacy_supplier_product_id IS NOT NULL)
  THEN RAISE EXCEPTION 'CANBOSO_READ_ONLY_OFFER'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER canboso_read_only_offer BEFORE INSERT OR UPDATE ON supplier_offers
FOR EACH ROW EXECUTE FUNCTION guard_canboso_read_only_offer();

-- Only validated normalized metadata is cached, never raw vendor payloads or delivery data.
CREATE TABLE supplier_read_state(
  supplier_id text NOT NULL REFERENCES suppliers(id),
  endpoint text NOT NULL CHECK(endpoint IN ('products','balance','orders')),
  data jsonb,
  fetched_at timestamptz,
  last_attempt_at timestamptz,
  error_code text,
  PRIMARY KEY(supplier_id,endpoint)
);
CREATE TABLE supplier_read_quota(
  supplier_id text PRIMARY KEY REFERENCES suppliers(id),
  next_request_at timestamptz NOT NULL DEFAULT '-infinity',
  blocked_until timestamptz NOT NULL DEFAULT '-infinity'
);
INSERT INTO supplier_read_quota(supplier_id) VALUES('canboso');

-- Future P03 contract identity. No purchase transport is enabled by this column.
ALTER TABLE supplier_purchases ADD COLUMN idempotency_key text
  CHECK(idempotency_key IS NULL OR (length(idempotency_key) BETWEEN 8 AND 128));
CREATE UNIQUE INDEX supplier_purchase_idempotency_uidx
  ON supplier_purchases(supplier_id,idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE FUNCTION guard_supplier_idempotency_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.supplier_id IS DISTINCT FROM OLD.supplier_id
      OR NEW.supplier_product_id IS DISTINCT FROM OLD.supplier_product_id
      OR NEW.operation_key IS DISTINCT FROM OLD.operation_key
      OR NEW.request_fingerprint IS DISTINCT FROM OLD.request_fingerprint
      THEN RAISE EXCEPTION 'SUPPLIER_BINDING_IMMUTABLE'; END IF;
    IF NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
      THEN RAISE EXCEPTION 'SUPPLIER_IDEMPOTENCY_IMMUTABLE'; END IF;
  END IF;
  IF NEW.supplier_id='canboso' AND
     (NEW.idempotency_key IS NULL OR NEW.request_fingerprint IS NULL OR NEW.request_fingerprint !~ '^[a-f0-9]{64}$')
  THEN RAISE EXCEPTION 'CANBOSO_PURCHASE_IDENTITY_REQUIRED'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER supplier_idempotency_identity BEFORE INSERT OR UPDATE ON supplier_purchases
FOR EACH ROW EXECUTE FUNCTION guard_supplier_idempotency_identity();

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['supplier_read_state','supplier_read_quota'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
    IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon',t); END IF;
    IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated',t); END IF;
  END LOOP;
END $$;
-- Verification on local/preview clone only:
-- SELECT id,status,capabilities FROM suppliers WHERE id='canboso'; -- DISABLED/purchase=false
-- SELECT count(*) FROM supplier_offers WHERE supplier_id='canboso' AND (enabled OR store_product_id IS NOT NULL); -- 0
-- SELECT supplier_id,external_product_id,count(*) FROM supplier_offers GROUP BY 1,2 HAVING count(*)>1; -- 0
-- Rollback: disable CANBOSO_READ_ONLY_ENABLED, revert app; retain additive columns/tables.
-- ALTER TABLE briefly locks supplier_offers/supplier_purchases; indexes scan purchases.
-- No bulk backfill or vendor calls. Schedule schema expansion before new API code.
COMMIT;
