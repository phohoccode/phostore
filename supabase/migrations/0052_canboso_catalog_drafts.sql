BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

-- Disabled source offers may be bound to unpublished store drafts. Enabling an
-- offer still requires the separate purchase control and supplier approval.
CREATE OR REPLACE FUNCTION guard_canboso_read_only_offer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.supplier_id='canboso' AND
     (NEW.legacy_supplier_product_id IS NOT NULL OR
       (NEW.store_product_id IS NOT NULL AND NOT EXISTS(
         SELECT 1 FROM store_products p WHERE p.id=NEW.store_product_id AND p.supplier_offer_id=NEW.id)) OR
       (NEW.enabled AND NOT EXISTS(
         SELECT 1 FROM canboso_purchase_control pc JOIN suppliers s ON s.id='canboso'
         WHERE pc.singleton AND pc.enabled AND s.status='ENABLED')))
  THEN RAISE EXCEPTION 'CANBOSO_READ_ONLY_OFFER'; END IF;
  RETURN NEW;
END $$;
-- No data, purchase flag, price, offer enablement or publication is changed.
COMMIT;
