import { publicRows, stockCtes } from '../catalog/catalog-read.sql.js';

// Reuse publication + conservative stock gates. Checkout never invokes suppliers.
export const checkoutProductSql = `WITH candidates AS (
 SELECT pub.*,s.version,s.usage_instructions,s.warranty_policy,p.cost_price_vnd,p.supplier_id,p.supplier_product_id,
 p.id AS source_id,s.supplier_offer_id,p.product_type,p.purchase_requirements,
 jsonb_build_object('deliveryType',o.metadata->>'deliveryType') AS offer_metadata
 FROM (${publicRows}) pub
 JOIN store_products s ON s.id=pub.id
 JOIN catalog_supplier_projection p ON p.id=COALESCE(s.supplier_product_id,s.supplier_offer_id)
 LEFT JOIN supplier_offers o ON o.id=s.supplier_offer_id
 WHERE pub.id=$1 AND NOT EXISTS(SELECT 1 FROM settings cfg
   WHERE cfg.key='sales_maintenance' AND cfg.value->>'enabled' IS DISTINCT FROM 'false')
), ${stockCtes('$2')} SELECT * FROM stocked`;
