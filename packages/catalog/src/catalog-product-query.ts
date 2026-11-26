/** Shared Admin product row shape; source gating stays in the database projection. */
export const titleApproved = `(EXISTS(SELECT 1 FROM audit_logs a WHERE a.aggregate_id=s.id AND a.action='STORE_PRODUCT_UPDATED' AND (a.metadata->'fields') ? 'title'))`;
export const descriptionApproved = `(EXISTS(SELECT 1 FROM audit_logs a WHERE a.aggregate_id=s.id AND a.action='STORE_PRODUCT_UPDATED' AND (a.metadata->'fields') ? 'description'))`;

/** Normalize category names into a canonical grouping key shared across Admin and Storefront. */
export function categoryGroupKey(column: string): string {
  return `lower(btrim(regexp_replace(${column},'[[:space:]]+',' ','g')))`;
}

/** Normalize a category display label by collapsing internal whitespace and trimming edges. */
export function categoryDisplayNameSql(column: string): string {
  return `btrim(regexp_replace(${column},'[[:space:]]+',' ','g'))`;
}

/** SQL predicate matching any category sharing the selected category's normalized name. */
export function categoryGroupMemberSql(
  column: string,
  selectedParam: string,
  activeOnly = false,
): string {
  return `${column} IN (SELECT member.id FROM categories member JOIN categories selected ON ${categoryGroupKey('member.name')} = ${categoryGroupKey('selected.name')} WHERE ${activeOnly ? 'member.active=true AND ' : ''}selected.id=${selectedParam})`;
}
const sourceJoin = `JOIN catalog_supplier_projection source ON source.id=COALESCE(s.supplier_product_id,s.supplier_offer_id)
 LEFT JOIN supplier_offers so ON so.id=s.supplier_offer_id
 LEFT JOIN suppliers supplier_gate ON supplier_gate.id=source.supplier_id`;
export const catalogProductSelect = `SELECT s.id,s.website_image_path,s.display_name,s.display_description,s.usage_instructions,s.warranty_policy,s.sale_price_vnd,s.sellable,s.margin_floor_bps,s.version,s.sort_order,s.reviewed_cost_price_vnd,s.overrides_updated_at,${titleApproved} AS title_approved,s.updated_at,source.supplier_product_id AS supplier_product_id,source.name AS supplier_name,source.description AS supplier_description,COALESCE(source.cost_price_vnd,CASE WHEN so.price_currency IN ('VND','UNVERIFIED') AND so.price_amount=trunc(so.price_amount) AND so.price_amount BETWEEN 0 AND 9007199254740991 THEN so.price_amount::bigint END) AS cost_price_vnd,source.stock_qty AS stock_qty,source.stock_status AS stock_status,(source.supplier_active AND COALESCE(supplier_gate.status='ENABLED',true)) AS supplier_active,source.synced_at AS synced_at,source.availability_status,source.availability_reason,source.availability_source,source.availability_checked_at,source.availability_stock_qty,c.id AS category_id,c.name AS category_name,source.supplier_id,source.product_type,source.purchase_requirements,so.metadata->>'deliveryType' AS delivery_type FROM store_products s ${sourceJoin} LEFT JOIN categories c ON c.id=source.category_id`;
