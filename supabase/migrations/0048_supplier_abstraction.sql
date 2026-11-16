BEGIN;

-- P01 additive expansion. Legacy supplier_products remains unchanged and continues
-- to be SumiStore-only; this namespace is the forward-compatible binding layer.
CREATE TABLE IF NOT EXISTS suppliers (
  id text PRIMARY KEY CHECK (id ~ '^[a-z][a-z0-9_-]{1,63}$'),
  display_name text NOT NULL,
  status text NOT NULL DEFAULT 'DISABLED' CHECK (status IN ('ENABLED','DISABLED')),
  capabilities jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO suppliers(id,display_name,status,capabilities)
VALUES ('sumistore','SumiStore','ENABLED',
  '{"pagination":true,"stockSemantics":"quantity","fulfillment":"immediate","orderLookup":"unknown","idempotency":"unverified","currency":"VND"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS supplier_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id text NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
  external_product_id text NOT NULL CHECK (external_product_id ~ '^[A-Za-z0-9_-]{1,200}$'),
  legacy_supplier_product_id uuid REFERENCES supplier_products(id) ON DELETE SET NULL,
  store_product_id uuid REFERENCES store_products(id) ON DELETE SET NULL,
  enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (supplier_id, external_product_id)
);

INSERT INTO supplier_offers(supplier_id,external_product_id,legacy_supplier_product_id,store_product_id,enabled)
SELECT 'sumistore', sp.supplier_product_id, sp.id, st.id, sp.supplier_active
FROM supplier_products sp
LEFT JOIN store_products st ON st.supplier_product_id=sp.id
WHERE sp.supplier='SUMISTORE'
ON CONFLICT (supplier_id,external_product_id) DO UPDATE SET
  legacy_supplier_product_id=EXCLUDED.legacy_supplier_product_id,
  store_product_id=COALESCE(EXCLUDED.store_product_id,supplier_offers.store_product_id),
  enabled=EXCLUDED.enabled,
  updated_at=now();

ALTER TABLE supplier_purchases
  ADD COLUMN IF NOT EXISTS supplier_id text NOT NULL DEFAULT 'sumistore' REFERENCES suppliers(id) ON DELETE RESTRICT;
ALTER TABLE supplier_purchases
  ADD COLUMN IF NOT EXISTS operation_key text;
ALTER TABLE supplier_purchases
  ADD COLUMN IF NOT EXISTS request_fingerprint text;
ALTER TABLE supplier_purchases
  ADD CONSTRAINT supplier_purchase_supplier_id_format CHECK (supplier_id ~ '^[a-z][a-z0-9_-]{1,63}$');
CREATE UNIQUE INDEX IF NOT EXISTS supplier_purchases_supplier_operation_uidx
  ON supplier_purchases(supplier_id,operation_key) WHERE operation_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS supplier_offers_store_product_idx ON supplier_offers(store_product_id);

-- Supplier selection is an independent dimension from sales/delivery channel.
ALTER TABLE orders ADD COLUMN supplier_id text NOT NULL DEFAULT 'sumistore'
  REFERENCES suppliers(id) ON DELETE RESTRICT;
ALTER TABLE orders ADD COLUMN supplier_offer_id uuid REFERENCES supplier_offers(id) ON DELETE RESTRICT;
UPDATE orders o SET supplier_offer_id=f.id FROM supplier_offers f
WHERE f.supplier_id='sumistore' AND f.external_product_id=o.supplier_product_snapshot
  AND o.supplier_offer_id IS NULL;

-- Populate the forward namespace for every subsequent legacy catalog insert/sync.
CREATE FUNCTION sync_legacy_supplier_offer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO supplier_offers(supplier_id,external_product_id,legacy_supplier_product_id,enabled)
  VALUES('sumistore',NEW.supplier_product_id,NEW.id,NEW.supplier_active)
  ON CONFLICT(supplier_id,external_product_id) DO UPDATE SET
    legacy_supplier_product_id=EXCLUDED.legacy_supplier_product_id,
    enabled=EXCLUDED.enabled,updated_at=now();
  RETURN NEW;
END $$;
CREATE TRIGGER supplier_products_offer_sync AFTER INSERT OR UPDATE ON supplier_products
FOR EACH ROW EXECUTE FUNCTION sync_legacy_supplier_offer();
CREATE FUNCTION sync_legacy_store_offer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE supplier_offers SET store_product_id=NEW.id,updated_at=now()
  WHERE legacy_supplier_product_id=NEW.supplier_product_id;
  RETURN NEW;
END $$;
CREATE TRIGGER store_products_offer_sync AFTER INSERT ON store_products
FOR EACH ROW EXECUTE FUNCTION sync_legacy_store_offer();

CREATE FUNCTION guard_order_supplier_binding() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE offer supplier_offers%ROWTYPE;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF ROW(NEW.supplier_id,NEW.supplier_offer_id) IS DISTINCT FROM ROW(OLD.supplier_id,OLD.supplier_offer_id)
      THEN RAISE EXCEPTION 'ORDER_SUPPLIER_IMMUTABLE'; END IF;
  ELSE
    IF NEW.supplier_offer_id IS NULL AND NEW.supplier_id='sumistore' THEN
      SELECT * INTO offer FROM supplier_offers
        WHERE supplier_id=NEW.supplier_id AND external_product_id=NEW.supplier_product_snapshot;
      NEW.supplier_offer_id=offer.id;
    END IF;
    IF NEW.supplier_offer_id IS NOT NULL THEN
      SELECT * INTO offer FROM supplier_offers WHERE id=NEW.supplier_offer_id;
      IF offer.supplier_id IS DISTINCT FROM NEW.supplier_id
        OR offer.external_product_id IS DISTINCT FROM NEW.supplier_product_snapshot
        OR offer.store_product_id IS DISTINCT FROM NEW.store_product_id
      THEN RAISE EXCEPTION 'ORDER_SUPPLIER_BINDING_MISMATCH'; END IF;
    ELSIF NEW.supplier_id<>'sumistore' THEN
      RAISE EXCEPTION 'SUPPLIER_OFFER_REQUIRED';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER orders_supplier_binding BEFORE INSERT OR UPDATE ON orders
FOR EACH ROW EXECUTE FUNCTION guard_order_supplier_binding();

-- Backfill business operation identity, without touching price/content/attempts.
UPDATE supplier_purchases SET operation_key='purchase:'||order_id::text WHERE operation_key IS NULL;

CREATE FUNCTION bind_supplier_purchase() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE selected_supplier text; selected_product text;
BEGIN
  SELECT supplier_id,supplier_product_snapshot INTO selected_supplier,selected_product FROM orders WHERE id=NEW.order_id;
  IF NEW.supplier_id IS DISTINCT FROM selected_supplier
    OR (selected_product IS NOT NULL AND NEW.supplier_product_id IS DISTINCT FROM selected_product)
  THEN RAISE EXCEPTION 'PURCHASE_SUPPLIER_BINDING_MISMATCH'; END IF;
  NEW.operation_key=COALESCE(NEW.operation_key,'purchase:'||NEW.order_id::text);
  RETURN NEW;
END $$;
CREATE TRIGGER supplier_purchases_binding_insert BEFORE INSERT ON supplier_purchases
FOR EACH ROW EXECUTE FUNCTION bind_supplier_purchase();

CREATE OR REPLACE FUNCTION guard_supplier_purchase_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.supplier_id IS DISTINCT FROM NEW.supplier_id
     OR OLD.supplier_product_id IS DISTINCT FROM NEW.supplier_product_id
     OR OLD.operation_key IS DISTINCT FROM NEW.operation_key
     OR OLD.request_fingerprint IS DISTINCT FROM NEW.request_fingerprint
  THEN RAISE EXCEPTION 'SUPPLIER_BINDING_IMMUTABLE'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS supplier_purchase_binding_guard ON supplier_purchases;
CREATE TRIGGER supplier_purchase_binding_guard BEFORE UPDATE ON supplier_purchases
FOR EACH ROW EXECUTE FUNCTION guard_supplier_purchase_binding();

CREATE FUNCTION guard_supplier_offer_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.supplier_id IS DISTINCT FROM OLD.supplier_id OR NEW.external_product_id IS DISTINCT FROM OLD.external_product_id
    OR (OLD.legacy_supplier_product_id IS NOT NULL AND NEW.legacy_supplier_product_id IS NOT NULL
      AND NEW.legacy_supplier_product_id IS DISTINCT FROM OLD.legacy_supplier_product_id)
    OR (OLD.store_product_id IS NOT NULL AND NEW.store_product_id IS NOT NULL
      AND NEW.store_product_id IS DISTINCT FROM OLD.store_product_id)
  THEN RAISE EXCEPTION 'SUPPLIER_OFFER_IDENTITY_IMMUTABLE'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER supplier_offers_identity_guard BEFORE UPDATE ON supplier_offers
FOR EACH ROW EXECUTE FUNCTION guard_supplier_offer_identity();

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['suppliers','supplier_offers'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon',t); END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated',t); END IF;
  END LOOP;
END $$;

-- Verification (dry-run; execute manually on a local clone, never production):
-- SELECT supplier_id, count(*) FROM supplier_offers GROUP BY supplier_id;
-- SELECT supplier_id,operation_key,count(*) FROM supplier_purchases WHERE operation_key IS NOT NULL GROUP BY 1,2 HAVING count(*)>1;
-- Application rollback leaves this additive schema in place. See rollout runbook.
COMMIT;
