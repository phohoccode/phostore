BEGIN;
ALTER TABLE store_products ADD COLUMN reviewed_cost_price_vnd bigint CHECK(reviewed_cost_price_vnd IS NULL OR reviewed_cost_price_vnd>=0);
UPDATE store_products s SET reviewed_cost_price_vnd=p.cost_price_vnd FROM supplier_products p WHERE p.id=s.supplier_product_id AND s.sale_price_vnd IS NOT NULL;
COMMIT;
