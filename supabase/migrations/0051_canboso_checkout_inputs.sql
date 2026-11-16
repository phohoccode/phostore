BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

-- Native offer binding; never insert CanBoSo data into the legacy SumiStore table.
ALTER TABLE store_products ALTER COLUMN supplier_product_id DROP NOT NULL;
ALTER TABLE store_products ADD COLUMN supplier_offer_id uuid UNIQUE REFERENCES supplier_offers(id) ON DELETE RESTRICT;
ALTER TABLE store_products ADD CONSTRAINT store_one_source CHECK (
  (supplier_product_id IS NOT NULL)::integer+(supplier_offer_id IS NOT NULL)::integer=1
);
ALTER TABLE checkout_stock_reservations ALTER COLUMN supplier_product_id DROP NOT NULL;
ALTER TABLE checkout_stock_reservations ADD COLUMN supplier_offer_id uuid REFERENCES supplier_offers(id) ON DELETE RESTRICT;
ALTER TABLE checkout_stock_reservations ADD CONSTRAINT checkout_hold_one_source CHECK (
  (supplier_product_id IS NOT NULL)::integer+(supplier_offer_id IS NOT NULL)::integer=1
);
CREATE INDEX checkout_offer_stock_held_idx ON checkout_stock_reservations(supplier_offer_id,state,consumed_at);

CREATE OR REPLACE FUNCTION guard_canboso_read_only_offer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.supplier_id='canboso' AND
     (NEW.legacy_supplier_product_id IS NOT NULL OR
       ((NEW.enabled OR NEW.store_product_id IS NOT NULL) AND NOT EXISTS(
         SELECT 1 FROM canboso_purchase_control pc JOIN suppliers s ON s.id='canboso'
         WHERE pc.singleton AND pc.enabled AND s.status='ENABLED')))
  THEN RAISE EXCEPTION 'CANBOSO_READ_ONLY_OFFER'; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION bind_native_store_offer() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE offer supplier_offers%ROWTYPE;
BEGIN
  IF TG_OP='UPDATE' AND ROW(NEW.supplier_product_id,NEW.supplier_offer_id)
    IS DISTINCT FROM ROW(OLD.supplier_product_id,OLD.supplier_offer_id)
  THEN RAISE EXCEPTION 'STORE_SUPPLIER_IMMUTABLE'; END IF;
  IF NEW.supplier_offer_id IS NOT NULL THEN
    SELECT * INTO offer FROM supplier_offers WHERE id=NEW.supplier_offer_id FOR UPDATE;
    IF offer.supplier_id IS DISTINCT FROM 'canboso' OR
       (offer.store_product_id IS NOT NULL AND offer.store_product_id IS DISTINCT FROM NEW.id)
    THEN RAISE EXCEPTION 'STORE_SUPPLIER_BINDING_MISMATCH'; END IF;
    UPDATE supplier_offers SET store_product_id=NEW.id WHERE id=offer.id AND store_product_id IS NULL;
  END IF;
  RETURN NEW;
END $$;
-- AFTER: supplier_offers.store_product_id has an existing FK back to store_products.
CREATE TRIGGER native_store_offer AFTER INSERT OR UPDATE ON store_products
FOR EACH ROW EXECUTE FUNCTION bind_native_store_offer();

-- Input JSON is only a validated envelope. No raw email/account is stored here.
CREATE OR REPLACE FUNCTION guard_canboso_order_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE offer supplier_offers%ROWTYPE; terms jsonb; requirements jsonb;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.supplier_purchase_snapshot IS DISTINCT FROM OLD.supplier_purchase_snapshot
    THEN RAISE EXCEPTION 'SUPPLIER_TERMS_IMMUTABLE'; END IF;
  ELSIF NEW.supplier_id='canboso' AND NEW.payment_mode IS NOT NULL THEN
    SELECT * INTO offer FROM supplier_offers WHERE id=NEW.supplier_offer_id FOR SHARE;
    IF NOT FOUND OR NOT offer.enabled OR offer.price_currency IS DISTINCT FROM 'VND'
      OR offer.price_amount IS DISTINCT FROM NEW.cost_price_snapshot_vnd::numeric
      OR offer.stock_status<>'IN_STOCK' OR offer.stock_count IS NULL OR offer.stock_count<NEW.quantity
      OR offer.last_synced_at IS NULL OR offer.last_synced_at>now()+interval '5 seconds'
      OR offer.last_synced_at<now()-interval '60 seconds'
      OR NOT EXISTS(SELECT 1 FROM canboso_purchase_control pc JOIN suppliers s ON s.id='canboso'
        WHERE pc.singleton AND pc.enabled AND s.status='ENABLED')
    THEN RAISE EXCEPTION 'CANBOSO_OFFER_NOT_PURCHASABLE'; END IF;
    terms=NEW.supplier_purchase_snapshot;
    requirements=COALESCE(offer.metadata->'purchaseRequirements','{}'::jsonb);
    -- Legacy account snapshots (no inputs) remain compatible. New input paths
    -- must carry a v2 encrypted envelope, exact source terms, and keyed identity.
    IF terms->>'version' IS DISTINCT FROM '2' THEN
      IF offer.product_type IS DISTINCT FROM 'account' OR offer.external_product_id='slot_chatgpt_business'
        OR requirements->>'customerEmail'='true' OR requirements->>'customerAccounts'='true'
        OR requirements->>'slotMonths'='true'
      THEN RAISE EXCEPTION 'CANBOSO_PURCHASE_INPUT_UI_REQUIRED'; END IF;
      NEW.supplier_purchase_snapshot=jsonb_build_object('productType',offer.product_type,
        'purchaseRequirements',requirements,'currency',offer.price_currency,'amount',offer.price_amount::text,'approved',true);
    ELSE
      IF offer.product_type NOT IN ('account','slot','upgrade_account')
        OR offer.external_product_id='slot_chatgpt_business' OR requirements->>'slotMonths'='true'
      THEN RAISE EXCEPTION 'CANBOSO_VARIANT_PRICE_UNVERIFIED'; END IF;
      IF terms->>'productType' IS DISTINCT FROM offer.product_type
        OR terms->'purchaseRequirements' IS DISTINCT FROM requirements
        OR terms->>'currency' IS DISTINCT FROM 'VND' OR terms->>'approved' IS DISTINCT FROM 'true'
        OR (terms->>'amount')::numeric IS DISTINCT FROM offer.price_amount
        OR COALESCE(terms->>'inputFingerprint','') !~ '^[a-f0-9]{64}$'
        OR jsonb_typeof(terms->'inputs') IS DISTINCT FROM 'object'
        OR COALESCE(terms->'inputs'->>'ciphertext','') !~ '^[A-Za-z0-9+/]+={0,2}$'
        OR COALESCE(terms->'inputs'->>'nonce','') !~ '^[A-Za-z0-9+/]{16}$'
        OR COALESCE(terms->'inputs'->>'authTag','') !~ '^[A-Za-z0-9+/]{22}==$'
        OR COALESCE(terms->'inputs'->>'keyVersion','') !~ '^[A-Za-z0-9_-]{1,64}$'
        OR (terms - ARRAY['version','productType','purchaseRequirements','currency','amount','approved','inputFingerprint','inputs']) <> '{}'::jsonb
        OR ((terms->'inputs') - ARRAY['ciphertext','nonce','authTag','keyVersion']) <> '{}'::jsonb
      THEN RAISE EXCEPTION 'CANBOSO_INPUT_ENVELOPE_REQUIRED'; END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- Read-only projection for the existing Admin/public catalog. Legacy rows are
-- unchanged; native offer rows preserve separate identity and currency rules.
CREATE VIEW catalog_supplier_projection AS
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
 JOIN canboso_purchase_control pc ON pc.singleton WHERE o.supplier_id='canboso';
REVOKE ALL ON catalog_supplier_projection FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON catalog_supplier_projection FROM anon; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON catalog_supplier_projection FROM authenticated; END IF;
END $$;
-- No control row, feature flag, offer, product, or existing order is enabled/rewritten.
COMMIT;
