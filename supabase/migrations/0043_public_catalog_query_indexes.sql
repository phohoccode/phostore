BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;
-- Match the actual public ILIKE predicates, rather than a tsvector expression.
CREATE INDEX store_products_public_title_search_idx
  ON store_products USING gin(display_name gin_trgm_ops)
  WHERE sellable=true AND sale_price_vnd>0;
CREATE INDEX store_products_public_description_search_idx
  ON store_products USING gin(display_description gin_trgm_ops)
  WHERE sellable=true AND sale_price_vnd>0;
CREATE INDEX store_products_public_newest_idx
  ON store_products(updated_at DESC,id ASC)
  WHERE sellable=true AND sale_price_vnd>0;
CREATE INDEX store_products_public_price_asc_idx
  ON store_products(sale_price_vnd ASC,id ASC)
  WHERE sellable=true AND sale_price_vnd>0;
CREATE INDEX store_products_public_price_desc_idx
  ON store_products(sale_price_vnd DESC,id ASC)
  WHERE sellable=true AND sale_price_vnd>0;
COMMIT;
