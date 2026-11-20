BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- Keep the projection contract and supplier gates unchanged, but make the
-- singleton controls init-plans instead of joining them to every offer row.
-- The existing singleton primary keys permit at most one matching row. Missing
-- controls keep the same fail-closed result and cannot multiply catalog rows.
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
     ELSE false
   END),
 o.last_synced_at,NULL::text,NULL::text,NULL::text,NULL::timestamptz,NULL::integer,
 o.supplier_id,o.product_type,COALESCE(o.metadata->'purchaseRequirements','{}'::jsonb)
 FROM supplier_offers o
 JOIN suppliers sp ON sp.id=o.supplier_id
 LEFT JOIN categories c ON c.supplier_category_id=o.supplier_id||':'||(o.metadata->>'categoryId')
 WHERE o.supplier_id<>'sumistore';

COMMIT;
