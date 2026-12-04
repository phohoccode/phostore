BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

INSERT INTO suppliers(id, display_name, status, capabilities)
VALUES (
  'lehai',
  'LeHai Premium',
  'DISABLED',
  '{"pagination":false,"stockSemantics":"quantity","fulfillment":"mixed","orderLookup":"supported","idempotency":"verified","currency":"VND","operationalCurrency":"VND","idempotencyGuarantee":"VERIFIED","purchase":false}'::jsonb
)
ON CONFLICT(id) DO NOTHING;

CREATE TABLE lehai_purchase_control (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false
);
INSERT INTO lehai_purchase_control(singleton) VALUES(true);
ALTER TABLE lehai_purchase_control ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON lehai_purchase_control FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON lehai_purchase_control FROM anon; END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON lehai_purchase_control FROM authenticated; END IF;
END $$;

CREATE OR REPLACE FUNCTION bind_native_store_offer() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE offer supplier_offers%ROWTYPE;
BEGIN
  IF TG_OP='UPDATE' AND ROW(NEW.supplier_product_id,NEW.supplier_offer_id)
    IS DISTINCT FROM ROW(OLD.supplier_product_id,OLD.supplier_offer_id)
  THEN RAISE EXCEPTION 'STORE_SUPPLIER_IMMUTABLE'; END IF;
  IF NEW.supplier_offer_id IS NOT NULL THEN
    SELECT * INTO offer FROM supplier_offers WHERE id=NEW.supplier_offer_id FOR UPDATE;
    IF offer.supplier_id NOT IN ('canboso','vuavia','nghienai','lehai') OR offer.id IS NULL OR
       (offer.store_product_id IS NOT NULL AND offer.store_product_id IS DISTINCT FROM NEW.id)
    THEN RAISE EXCEPTION 'STORE_SUPPLIER_BINDING_MISMATCH'; END IF;
    UPDATE supplier_offers SET store_product_id=NEW.id WHERE id=offer.id AND store_product_id IS NULL;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION guard_lehai_offer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.supplier_id='lehai' AND (NEW.legacy_supplier_product_id IS NOT NULL OR
    (NEW.enabled AND (NEW.price_currency IS DISTINCT FROM 'VND' OR NEW.price_amount IS NULL
      OR NEW.price_amount<=0 OR NEW.price_amount<>trunc(NEW.price_amount)
      OR NEW.product_type NOT IN ('account','slot','upgrade_account')
      OR COALESCE(NEW.metadata->>'unsupportedReason','')<>''
      OR NOT EXISTS(SELECT 1 FROM lehai_purchase_control pc JOIN suppliers s ON s.id='lehai'
        WHERE pc.singleton AND pc.enabled AND s.status='ENABLED'))))
  THEN RAISE EXCEPTION 'LEHAI_OFFER_NOT_APPROVED'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER lehai_offer_guard BEFORE INSERT OR UPDATE ON supplier_offers
  FOR EACH ROW EXECUTE FUNCTION guard_lehai_offer();

CREATE FUNCTION guard_lehai_order() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE offer supplier_offers%ROWTYPE; terms jsonb; requirements jsonb;
BEGIN
  IF TG_OP='INSERT' AND NEW.supplier_id='lehai' AND NEW.payment_mode IS NOT NULL THEN
    SELECT * INTO offer FROM supplier_offers WHERE id=NEW.supplier_offer_id FOR SHARE;
    IF NOT FOUND OR NOT offer.enabled OR offer.price_currency IS DISTINCT FROM 'VND'
      OR offer.price_amount IS DISTINCT FROM NEW.cost_price_snapshot_vnd::numeric
      OR offer.stock_status<>'IN_STOCK' OR COALESCE(offer.stock_count,0)<NEW.quantity
      OR offer.last_synced_at IS NULL OR offer.last_synced_at<now()-interval '60 seconds'
      OR offer.last_synced_at>now()+interval '5 seconds'
      OR offer.product_type NOT IN ('account','slot','upgrade_account')
      OR COALESCE(offer.metadata->>'unsupportedReason','')<>''
      OR NOT EXISTS(SELECT 1 FROM lehai_purchase_control pc JOIN suppliers s ON s.id='lehai'
        WHERE pc.singleton AND pc.enabled AND s.status='ENABLED')
    THEN RAISE EXCEPTION 'LEHAI_OFFER_NOT_PURCHASABLE'; END IF;
    terms=NEW.supplier_purchase_snapshot;
    requirements=COALESCE(offer.metadata->'purchaseRequirements','{}'::jsonb);
    IF terms->>'version' IS DISTINCT FROM '2' THEN
      IF offer.product_type IS DISTINCT FROM 'account'
        OR requirements->>'customerEmail'='true' OR requirements->>'customerAccounts'='true'
      THEN RAISE EXCEPTION 'LEHAI_PURCHASE_INPUT_REQUIRED'; END IF;
      NEW.supplier_purchase_snapshot=jsonb_build_object('productType',offer.product_type,
        'purchaseRequirements',requirements,'currency',offer.price_currency,'amount',offer.price_amount::text,'approved',true);
    ELSE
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
      THEN RAISE EXCEPTION 'LEHAI_INPUT_ENVELOPE_REQUIRED'; END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER orders_lehai_terms BEFORE INSERT ON orders
  FOR EACH ROW EXECUTE FUNCTION guard_lehai_order();

CREATE OR REPLACE VIEW catalog_supplier_projection AS
 SELECT p.id,p.supplier_product_id,p.name,p.description,p.category_id,p.cost_price_vnd,
 p.stock_qty,p.stock_status,p.supplier_active,p.synced_at,p.availability_status,
 p.availability_reason,p.availability_source,p.availability_checked_at,p.availability_stock_qty,
 'sumistore'::text AS supplier_id,'account'::text AS product_type,'{}'::jsonb AS purchase_requirements
 FROM supplier_products p
 UNION ALL
 SELECT o.id,o.external_product_id,o.title,o.description,c.id,
 CASE WHEN o.price_currency='VND' AND o.price_amount=trunc(o.price_amount)
   AND o.price_amount BETWEEN 0 AND 9007199254740991 THEN o.price_amount::bigint END,
 o.stock_count,o.stock_status,
 (o.enabled AND sp.status='ENABLED' AND
   CASE
     WHEN o.supplier_id='canboso' THEN COALESCE((SELECT pc.enabled FROM canboso_purchase_control pc WHERE pc.singleton),false)
     WHEN o.supplier_id='vuavia' THEN COALESCE((SELECT vp.enabled FROM vuavia_purchase_control vp WHERE vp.singleton),false)
       AND COALESCE((SELECT vp.currency_verified FROM vuavia_purchase_control vp WHERE vp.singleton),false)
     WHEN o.supplier_id='nghienai' THEN COALESCE((SELECT nc.enabled FROM nghienai_purchase_control nc WHERE nc.singleton),false)
     WHEN o.supplier_id='lehai' THEN COALESCE((SELECT lc.enabled FROM lehai_purchase_control lc WHERE lc.singleton),false)
     ELSE false
   END),
 o.last_synced_at,NULL::text,NULL::text,NULL::text,NULL::timestamptz,NULL::integer,
 o.supplier_id,o.product_type,COALESCE(o.metadata->'purchaseRequirements','{}'::jsonb)
 FROM supplier_offers o
 JOIN suppliers sp ON sp.id=o.supplier_id
 LEFT JOIN categories c ON c.supplier_category_id=o.supplier_id||':'||(o.metadata->>'categoryId')
 WHERE o.supplier_id<>'sumistore';

COMMIT;
