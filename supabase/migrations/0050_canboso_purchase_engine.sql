BEGIN;
-- Separate deployment authorization; migration never enables purchases or offers.
CREATE TABLE canboso_purchase_control (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false
);
INSERT INTO canboso_purchase_control(singleton) VALUES(true);
ALTER TABLE canboso_purchase_control ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON canboso_purchase_control FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON canboso_purchase_control FROM anon; END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON canboso_purchase_control FROM authenticated; END IF;
END $$;

-- Still no store-product mapping/publication in P03. Internal offers may only
-- be enabled after the separate deployment control and supplier approval.
CREATE OR REPLACE FUNCTION guard_canboso_read_only_offer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.supplier_id='canboso' AND
     (NEW.store_product_id IS NOT NULL OR NEW.legacy_supplier_product_id IS NOT NULL
       OR (NEW.enabled AND NOT EXISTS(
         SELECT 1 FROM canboso_purchase_control pc JOIN suppliers s ON s.id='canboso'
         WHERE pc.singleton AND pc.enabled AND s.status='ENABLED'
       )))
  THEN RAISE EXCEPTION 'CANBOSO_READ_ONLY_OFFER'; END IF;
  RETURN NEW;
END $$;

-- Snapshot source terms at order creation. PII inputs will be accepted by P04
-- only after its UI and consent contract; current checkout never accepts them.
ALTER TABLE orders ADD COLUMN supplier_purchase_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb
  CHECK(jsonb_typeof(supplier_purchase_snapshot)='object');
CREATE FUNCTION guard_canboso_order_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE offer supplier_offers%ROWTYPE;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.supplier_purchase_snapshot IS DISTINCT FROM OLD.supplier_purchase_snapshot
    THEN RAISE EXCEPTION 'SUPPLIER_TERMS_IMMUTABLE'; END IF;
  ELSIF NEW.supplier_id='canboso' AND NEW.payment_mode IS NOT NULL THEN
    SELECT * INTO offer FROM supplier_offers WHERE id=NEW.supplier_offer_id FOR SHARE;
    IF NOT FOUND OR NOT offer.enabled OR offer.price_currency IS DISTINCT FROM 'VND'
      OR offer.price_amount IS DISTINCT FROM NEW.cost_price_snapshot_vnd::numeric
      OR offer.stock_status<>'IN_STOCK' OR offer.stock_count IS NULL OR offer.stock_count<NEW.quantity
      OR offer.last_synced_at IS NULL OR offer.last_synced_at<now()-interval '60 seconds'
      OR NOT EXISTS(SELECT 1 FROM canboso_purchase_control pc JOIN suppliers s ON s.id='canboso'
        WHERE pc.singleton AND pc.enabled AND s.status='ENABLED')
    THEN RAISE EXCEPTION 'CANBOSO_OFFER_NOT_PURCHASABLE'; END IF;
    -- Current checkout has no consented input collection. Block before payment,
    -- including special Business Slot even if catalog type is inconsistent.
    IF offer.product_type IS DISTINCT FROM 'account' OR offer.external_product_id='slot_chatgpt_business'
      OR COALESCE((offer.metadata->'purchaseRequirements'->>'customerEmail')::boolean,false)
      OR COALESCE((offer.metadata->'purchaseRequirements'->>'customerAccounts')::boolean,false)
    THEN RAISE EXCEPTION 'CANBOSO_PURCHASE_INPUT_UI_REQUIRED'; END IF;
    NEW.supplier_purchase_snapshot=jsonb_build_object(
      'productType',offer.product_type,'purchaseRequirements',COALESCE(offer.metadata->'purchaseRequirements','{}'::jsonb),
      'currency',offer.price_currency,'amount',offer.price_amount::text,'approved',true);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER orders_canboso_terms BEFORE INSERT OR UPDATE ON orders
FOR EACH ROW EXECUTE FUNCTION guard_canboso_order_snapshot();

-- P03 additive purchase-intent escrow. It stores only encrypted supplier inputs;
-- buyer keys and supplier delivery secrets never enter this table in plaintext.
ALTER TABLE supplier_purchases
  ADD COLUMN IF NOT EXISTS input_ciphertext bytea,
  ADD COLUMN IF NOT EXISTS input_nonce bytea,
  ADD COLUMN IF NOT EXISTS input_auth_tag bytea,
  ADD COLUMN IF NOT EXISTS input_key_version text;

ALTER TABLE supplier_purchases DROP CONSTRAINT IF EXISTS p03_purchase_input_sealed;
ALTER TABLE supplier_purchases ADD CONSTRAINT p03_purchase_input_sealed CHECK (
  (input_ciphertext IS NULL AND input_nonce IS NULL AND input_auth_tag IS NULL AND input_key_version IS NULL)
  OR (input_ciphertext IS NOT NULL AND input_nonce IS NOT NULL AND octet_length(input_nonce)=12
      AND input_auth_tag IS NOT NULL AND octet_length(input_auth_tag)=16
      AND input_key_version IS NOT NULL AND input_key_version ~ '^[A-Za-z0-9_-]{1,64}$')
);

CREATE OR REPLACE FUNCTION guard_p03_purchase_input() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.input_ciphertext IS NOT NULL AND ROW(NEW.input_ciphertext,NEW.input_nonce,NEW.input_auth_tag,NEW.input_key_version)
    IS DISTINCT FROM ROW(OLD.input_ciphertext,OLD.input_nonce,OLD.input_auth_tag,OLD.input_key_version)
  THEN RAISE EXCEPTION 'PURCHASE_INPUT_IMMUTABLE'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS supplier_purchase_input_guard ON supplier_purchases;
CREATE TRIGGER supplier_purchase_input_guard BEFORE UPDATE ON supplier_purchases
FOR EACH ROW EXECUTE FUNCTION guard_p03_purchase_input();

CREATE INDEX IF NOT EXISTS supplier_purchases_reconciliation_idx
  ON supplier_purchases(supplier_id,state,updated_at,id)
  WHERE state='RECONCILING';
COMMIT;
