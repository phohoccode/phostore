BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

INSERT INTO suppliers(id,display_name,status,capabilities)
VALUES('vuavia','VuaVia','DISABLED','{"pagination":true,"stockSemantics":"quantity","fulfillment":"mixed","orderLookup":"supported","idempotency":"unverified","currency":"UNVERIFIED","purchase":false}')
ON CONFLICT(id) DO NOTHING;

-- Only one new env secret. Deployment/owner approval remains durable DB state.
CREATE TABLE vuavia_purchase_control (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false,
  currency_verified boolean NOT NULL DEFAULT false,
  approved_by text,
  approved_at timestamptz,
  verification_reference text,
  CHECK(NOT enabled OR (currency_verified AND length(trim(approved_by))>0 AND approved_by IS NOT NULL
    AND approved_at IS NOT NULL AND length(trim(verification_reference))>0 AND verification_reference IS NOT NULL))
);
INSERT INTO vuavia_purchase_control(singleton) VALUES(true);
ALTER TABLE vuavia_purchase_control ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vuavia_purchase_control FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON vuavia_purchase_control FROM anon; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON vuavia_purchase_control FROM authenticated; END IF;
END $$;

ALTER TABLE supplier_offers DROP CONSTRAINT supplier_offers_price_currency_check;
ALTER TABLE supplier_offers ADD CONSTRAINT supplier_offers_price_currency_check CHECK(price_currency IN ('VND','USD','UNVERIFIED'));

CREATE OR REPLACE FUNCTION bind_native_store_offer() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE offer supplier_offers%ROWTYPE;
BEGIN
  IF TG_OP='UPDATE' AND ROW(NEW.supplier_product_id,NEW.supplier_offer_id)
    IS DISTINCT FROM ROW(OLD.supplier_product_id,OLD.supplier_offer_id)
  THEN RAISE EXCEPTION 'STORE_SUPPLIER_IMMUTABLE'; END IF;
  IF NEW.supplier_offer_id IS NOT NULL THEN
    SELECT * INTO offer FROM supplier_offers WHERE id=NEW.supplier_offer_id FOR UPDATE;
    IF offer.supplier_id NOT IN ('canboso','vuavia') OR offer.id IS NULL OR
       (offer.store_product_id IS NOT NULL AND offer.store_product_id IS DISTINCT FROM NEW.id)
    THEN RAISE EXCEPTION 'STORE_SUPPLIER_BINDING_MISMATCH'; END IF;
    UPDATE supplier_offers SET store_product_id=NEW.id WHERE id=offer.id AND store_product_id IS NULL;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION guard_vuavia_offer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.supplier_id='vuavia' AND (NEW.legacy_supplier_product_id IS NOT NULL OR
   (NEW.enabled AND (NEW.price_currency IS DISTINCT FROM 'VND' OR NEW.price_amount IS NULL
    OR NEW.price_amount<=0 OR NEW.price_amount<>trunc(NEW.price_amount)
    OR COALESCE(NEW.metadata->>'deliveryType','') NOT IN ('AUTO','MANUAL')
    OR NOT EXISTS(SELECT 1 FROM vuavia_purchase_control pc JOIN suppliers s ON s.id='vuavia'
      WHERE pc.singleton AND pc.enabled AND pc.currency_verified AND s.status='ENABLED'))))
 THEN RAISE EXCEPTION 'VUAVIA_OFFER_NOT_APPROVED'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER vuavia_offer_guard BEFORE INSERT OR UPDATE ON supplier_offers FOR EACH ROW EXECUTE FUNCTION guard_vuavia_offer();

CREATE FUNCTION guard_vuavia_order() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE offer supplier_offers%ROWTYPE;
BEGIN
 IF TG_OP='INSERT' AND NEW.supplier_id='vuavia' AND NEW.payment_mode IS NOT NULL THEN
  SELECT * INTO offer FROM supplier_offers WHERE id=NEW.supplier_offer_id FOR SHARE;
  IF NOT FOUND OR NOT offer.enabled OR offer.price_currency IS DISTINCT FROM 'VND'
    OR offer.price_amount IS DISTINCT FROM NEW.cost_price_snapshot_vnd::numeric
    OR offer.stock_status<>'IN_STOCK' OR COALESCE(offer.stock_count,0)<NEW.quantity
    OR offer.last_synced_at IS NULL OR offer.last_synced_at<now()-interval '60 seconds'
    OR offer.last_synced_at>now()+interval '5 seconds'
    OR COALESCE(offer.metadata->>'deliveryType','') NOT IN ('AUTO','MANUAL')
    OR NOT EXISTS(SELECT 1 FROM vuavia_purchase_control pc JOIN suppliers s ON s.id='vuavia'
      WHERE pc.singleton AND pc.enabled AND pc.currency_verified AND s.status='ENABLED')
  THEN RAISE EXCEPTION 'VUAVIA_OFFER_NOT_PURCHASABLE'; END IF;
  NEW.supplier_purchase_snapshot=jsonb_build_object('currency','VND','amount',offer.price_amount::text,
    'deliveryType',offer.metadata->>'deliveryType','approved',true);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER orders_vuavia_terms BEFORE INSERT ON orders FOR EACH ROW EXECUTE FUNCTION guard_vuavia_order();

ALTER TABLE supplier_purchases
 ADD COLUMN supplier_poll_count integer NOT NULL DEFAULT 0 CHECK(supplier_poll_count>=0),
 ADD COLUMN supplier_next_poll_at timestamptz,
 ADD COLUMN supplier_poll_enabled boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX vuavia_supplier_order_identity ON supplier_purchases(supplier_id,supplier_order_code)
 WHERE supplier_id='vuavia' AND supplier_order_code IS NOT NULL;
CREATE FUNCTION guard_vuavia_purchase_reference() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.supplier_id='vuavia' THEN
  IF OLD.supplier_order_code IS NOT NULL AND NEW.supplier_order_code IS DISTINCT FROM OLD.supplier_order_code
  THEN RAISE EXCEPTION 'VUAVIA_ORDER_REFERENCE_IMMUTABLE'; END IF;
  IF NEW.supplier_order_code IS NOT NULL AND NEW.supplier_order_code !~ '^[1-9][0-9]{0,15}$'
  THEN RAISE EXCEPTION 'VUAVIA_ORDER_REFERENCE_INVALID'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER vuavia_purchase_reference BEFORE UPDATE ON supplier_purchases
 FOR EACH ROW EXECUTE FUNCTION guard_vuavia_purchase_reference();
CREATE INDEX vuavia_pending_poll_idx ON supplier_purchases(supplier_next_poll_at)
 WHERE supplier_id='vuavia' AND state='RECONCILING' AND supplier_poll_enabled;

-- Existing projection branches are retained verbatim; Vuavia adds a gated native branch.
CREATE OR REPLACE VIEW catalog_supplier_projection AS
 SELECT p.id,p.supplier_product_id,p.name,p.description,p.category_id,p.cost_price_vnd,
 p.stock_qty,p.stock_status,p.supplier_active,p.synced_at,p.availability_status,
 p.availability_reason,p.availability_source,p.availability_checked_at,p.availability_stock_qty,
 'sumistore'::text AS supplier_id,'account'::text AS product_type,'{}'::jsonb AS purchase_requirements
 FROM supplier_products p
 UNION ALL
 SELECT o.id,o.external_product_id,o.title,o.description,NULL::uuid,
 CASE WHEN o.price_currency='VND' AND o.price_amount=trunc(o.price_amount) AND o.price_amount BETWEEN 0 AND 9007199254740991
   THEN o.price_amount::bigint END,
 o.stock_count,o.stock_status,(o.enabled AND sp.status='ENABLED' AND pc.enabled),o.last_synced_at,
 NULL::text,NULL::text,NULL::text,NULL::timestamptz,NULL::integer,
 o.supplier_id,o.product_type,COALESCE(o.metadata->'purchaseRequirements','{}'::jsonb)
 FROM supplier_offers o JOIN suppliers sp ON sp.id=o.supplier_id
 JOIN canboso_purchase_control pc ON pc.singleton WHERE o.supplier_id='canboso'
 UNION ALL
 SELECT o.id,o.external_product_id,o.title,o.description,NULL::uuid,
 CASE WHEN o.price_currency='VND' AND pc.currency_verified AND o.price_amount=trunc(o.price_amount)
   AND o.price_amount BETWEEN 0 AND 9007199254740991 THEN o.price_amount::bigint END,
 o.stock_count,o.stock_status,(o.enabled AND sp.status='ENABLED' AND pc.enabled AND pc.currency_verified
   AND COALESCE(o.metadata->>'deliveryType','') IN ('AUTO','MANUAL')),o.last_synced_at,
 NULL::text,NULL::text,NULL::text,NULL::timestamptz,NULL::integer,
 o.supplier_id,o.product_type,'{}'::jsonb
 FROM supplier_offers o JOIN suppliers sp ON sp.id=o.supplier_id
 JOIN vuavia_purchase_control pc ON pc.singleton WHERE o.supplier_id='vuavia';

COMMIT;
