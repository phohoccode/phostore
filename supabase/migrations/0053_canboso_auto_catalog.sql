BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

-- Match the SumiStore workflow for offers cached before automatic catalog sync.
-- Source identity is native; never write CanBoSo products into supplier_products.
INSERT INTO store_products(supplier_offer_id,display_name,display_description,sellable)
SELECT id,COALESCE(title,external_product_id),description,false
FROM supplier_offers
WHERE supplier_id='canboso' AND last_synced_at IS NOT NULL AND store_product_id IS NULL
ORDER BY id
ON CONFLICT(supplier_offer_id) DO NOTHING;

-- Existing titles, descriptions, sale prices, images, versions, publication,
-- supplier enablement and purchase controls remain unchanged.
COMMIT;
