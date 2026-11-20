// These are the V1 publication gates, expressed only over customer-safe fields.
const titleApproved = `EXISTS(SELECT 1 FROM audit_logs a WHERE a.aggregate_id=s.id
  AND a.action='STORE_PRODUCT_UPDATED' AND (a.metadata->'fields') ? 'title')`;
const descriptionApproved = `EXISTS(SELECT 1 FROM audit_logs a WHERE a.aggregate_id=s.id
  AND a.action='STORE_PRODUCT_UPDATED' AND (a.metadata->'fields') ? 'description')`;
export const publicRows = `SELECT s.id,s.display_name,
  CASE WHEN ${descriptionApproved} THEN s.display_description END AS display_description,
  s.sale_price_vnd,s.updated_at,c.id AS category_id,c.name AS category_name,
  p.synced_at,p.stock_status,p.stock_qty,p.availability_checked_at,
  p.availability_status,p.availability_stock_qty,
  now() AS evaluated_at
FROM store_products s
JOIN catalog_supplier_projection p ON p.id=COALESCE(s.supplier_product_id,s.supplier_offer_id)
JOIN suppliers source_supplier ON source_supplier.id=p.supplier_id
LEFT JOIN categories c ON c.id=p.category_id AND c.active=true
WHERE s.sellable=true AND s.sale_price_vnd IS NOT NULL AND s.sale_price_vnd>0
  AND p.supplier_active=true AND source_supplier.status='ENABLED'
  AND ${titleApproved} AND (p.category_id IS NULL OR c.id IS NOT NULL)`;

/** Conservative stock precedence mirrors V1 reconcileStock; covered by parity tests. */
export const stockCtes = (maxAgeParameter: '$2' | '$3') => `observed AS (
 SELECT *,
   COALESCE(synced_at<=evaluated_at AND synced_at>=evaluated_at-(${maxAgeParameter}::int*interval '1 second'),false) AS supplier_fresh,
   COALESCE(availability_checked_at>=synced_at,false) AS preflight_current,
   COALESCE(availability_checked_at<=evaluated_at AND availability_checked_at>=evaluated_at-interval '45 seconds',false) AS preflight_fresh,
   (stock_status='OUT_OF_STOCK' OR (stock_qty IS NOT NULL AND stock_qty<=0)) AS catalog_empty
 FROM candidates
), classified AS (
 SELECT *,CASE
   WHEN catalog_empty THEN 'OUT_OF_STOCK'
   WHEN preflight_current THEN CASE WHEN preflight_fresh AND availability_status IN ('AVAILABLE','OUT_OF_STOCK')
     THEN availability_status ELSE 'UNKNOWN' END
   WHEN NOT supplier_fresh THEN 'UNKNOWN'
   WHEN stock_status='IN_STOCK' THEN 'AVAILABLE'
   ELSE 'UNKNOWN' END AS availability,
 CASE
   WHEN catalog_empty THEN CASE WHEN supplier_fresh THEN 'FRESH' ELSE 'STALE' END
   WHEN preflight_current THEN CASE WHEN NOT preflight_fresh THEN 'STALE'
     WHEN availability_status IN ('AVAILABLE','OUT_OF_STOCK') THEN 'FRESH' ELSE 'UNKNOWN' END
   WHEN NOT supplier_fresh THEN 'STALE'
   WHEN stock_status='UNKNOWN' THEN 'UNKNOWN' ELSE 'FRESH' END AS stock_freshness
 FROM observed
), stocked AS (
 SELECT *,CASE WHEN stock_freshness<>'FRESH' OR availability='UNKNOWN' THEN NULL
   WHEN availability='OUT_OF_STOCK' THEN 0
   WHEN preflight_current THEN availability_stock_qty ELSE stock_qty END AS stock_quantity
 FROM classified
)`;
