-- Synthetic seed only. No credentials or real customer/account data.
BEGIN;
INSERT INTO categories(supplier_category_id,name) VALUES ('seed-category','Synthetic category') ON CONFLICT (supplier_category_id) DO NOTHING;
INSERT INTO supplier_products(supplier_product_id,category_id,name,description,cost_price_vnd,stock_qty,stock_status)
SELECT 'seed-product',id,'Synthetic product','P01 seed product only',1000,0,'OUT_OF_STOCK' FROM categories WHERE supplier_category_id='seed-category'
ON CONFLICT (supplier_product_id) DO NOTHING;
INSERT INTO store_products(supplier_product_id,display_name,display_description,sale_price_vnd,sellable)
SELECT id,'Synthetic product','P01 seed product only',2000,false FROM supplier_products WHERE supplier_product_id='seed-product'
ON CONFLICT (supplier_product_id) DO NOTHING;
INSERT INTO settings(key,value) VALUES ('SALES_ENABLED','false'::jsonb),('LIVE_PURCHASE_ENABLED','false'::jsonb),('SALES_MAINTENANCE','true'::jsonb) ON CONFLICT(key) DO NOTHING;
COMMIT;
