BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

-- Supplier status is the source-wide sales gate. Keep per-product availability
-- from the sync while requiring the operator switch for SumiStore too.
CREATE OR REPLACE VIEW catalog_supplier_projection AS
 SELECT p.id,p.supplier_product_id,p.name,p.description,p.category_id,p.cost_price_vnd,
 p.stock_qty,p.stock_status,(p.supplier_active AND s.status='ENABLED') AS supplier_active,p.synced_at,
 p.availability_status,p.availability_reason,p.availability_source,p.availability_checked_at,p.availability_stock_qty,
 'sumistore'::text AS supplier_id,'account'::text AS product_type,'{}'::jsonb AS purchase_requirements
 FROM supplier_products p
 JOIN suppliers s ON s.id='sumistore'
 UNION ALL
 SELECT o.id,o.external_product_id,o.title,o.description,NULL::uuid,
 CASE WHEN o.price_currency='VND' AND o.price_amount=trunc(o.price_amount) AND o.price_amount BETWEEN 0 AND 9007199254740991
   THEN o.price_amount::bigint END,
 o.stock_count,o.stock_status,(o.enabled AND sp.status='ENABLED' AND pc.enabled),o.last_synced_at,
 NULL::text,NULL::text,NULL::text,NULL::timestamptz,NULL::integer,
 o.supplier_id,o.product_type,COALESCE(o.metadata->'purchaseRequirements','{}'::jsonb)
 FROM supplier_offers o JOIN suppliers sp ON sp.id=o.supplier_id
 JOIN canboso_purchase_control pc ON pc.singleton WHERE o.supplier_id='canboso';

COMMIT;
