BEGIN;
ALTER TABLE store_products ADD COLUMN IF NOT EXISTS website_image_path text;
DO $$ BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM pg_constraint WHERE conrelid='store_products'::regclass
   AND conname='store_products_website_image_path_check'
 ) THEN
   ALTER TABLE store_products ADD CONSTRAINT store_products_website_image_path_check
   CHECK (website_image_path IS NULL OR website_image_path ~ (
     '^' || id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]webp$'
   ));
 END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS store_products_website_image_path_uidx
 ON store_products(website_image_path) WHERE website_image_path IS NOT NULL;
COMMENT ON COLUMN store_products.website_image_path IS
 'Website-only immutable product-images object key. Never a URL or supplier/Bot payload.';
COMMIT;
