BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

-- CanBoSo does not expose a category endpoint. The read adapter stores its
-- stable emoji grouping in offer metadata; backfill those groups for existing
-- offers without changing prices, publication, stock or purchase gates.
INSERT INTO categories(supplier_category_id,name,active,fetched_at)
SELECT DISTINCT ON (COALESCE(metadata->>'categoryId','emoji:' || (metadata->>'emoji')))
  'canboso:'||COALESCE(
    NULLIF(metadata->>'categoryId',''),
    'emoji:' || trim(both '_' FROM regexp_replace(lower(metadata->>'emoji'),'[^a-z0-9]+','_','g'))
  ),
  COALESCE(
    NULLIF(trim(metadata->>'categoryName'),''),
    initcap(replace(trim(both '_' FROM regexp_replace(lower(metadata->>'emoji'),'[^a-z0-9]+','_','g')),'_',' '))
  ),
  true, last_synced_at
FROM supplier_offers
WHERE supplier_id='canboso'
  AND (
    metadata->>'categoryId' LIKE 'emoji:%'
    OR NULLIF(trim(metadata->>'emoji'),'') IS NOT NULL
  )
ORDER BY COALESCE(metadata->>'categoryId','emoji:' || (metadata->>'emoji')), last_synced_at DESC NULLS LAST, id
ON CONFLICT(supplier_category_id) DO UPDATE SET
  name=excluded.name,active=true,fetched_at=excluded.fetched_at;

CREATE OR REPLACE VIEW catalog_supplier_projection AS
 SELECT p.id,p.supplier_product_id,p.name,p.description,p.category_id,p.cost_price_vnd,
 p.stock_qty,p.stock_status,p.supplier_active,p.synced_at,p.availability_status,
 p.availability_reason,p.availability_source,p.availability_checked_at,p.availability_stock_qty,
 'sumistore'::text AS supplier_id,'account'::text AS product_type,'{}'::jsonb AS purchase_requirements
 FROM supplier_products p
 UNION ALL
 SELECT o.id,o.external_product_id,o.title,o.description,c.id,
 CASE WHEN o.price_currency='VND' AND o.price_amount=trunc(o.price_amount) AND o.price_amount BETWEEN 0 AND 9007199254740991
   THEN o.price_amount::bigint END,
 o.stock_count,o.stock_status,(o.enabled AND sp.status='ENABLED' AND pc.enabled),o.last_synced_at,
 NULL::text,NULL::text,NULL::text,NULL::timestamptz,NULL::integer,
 o.supplier_id,o.product_type,COALESCE(o.metadata->'purchaseRequirements','{}'::jsonb)
 FROM supplier_offers o JOIN suppliers sp ON sp.id=o.supplier_id
 JOIN canboso_purchase_control pc ON pc.singleton
 LEFT JOIN categories c ON c.supplier_category_id='canboso:'||(o.metadata->>'categoryId')
 WHERE o.supplier_id='canboso'
 UNION ALL
 SELECT o.id,o.external_product_id,o.title,o.description,c.id,
 CASE WHEN o.price_currency='VND' AND o.price_amount=trunc(o.price_amount)
   AND o.price_amount BETWEEN 0 AND 9007199254740991 THEN o.price_amount::bigint END,
 o.stock_count,o.stock_status,(o.enabled AND sp.status='ENABLED' AND pc.enabled AND pc.currency_verified
   AND COALESCE(o.metadata->>'deliveryType','') IN ('AUTO','MANUAL')),o.last_synced_at,
 NULL::text,NULL::text,NULL::text,NULL::timestamptz,NULL::integer,
 o.supplier_id,o.product_type,'{}'::jsonb
 FROM supplier_offers o JOIN suppliers sp ON sp.id=o.supplier_id
 JOIN vuavia_purchase_control pc ON pc.singleton
 LEFT JOIN categories c ON c.supplier_category_id='vuavia:'||(o.metadata->>'categoryId')
 WHERE o.supplier_id='vuavia';

COMMIT;
