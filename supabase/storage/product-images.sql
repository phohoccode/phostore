-- OPERATOR-ONLY setup, intentionally outside schema migrations.
-- Run in the selected Supabase project after reviewing the public asset policy.
-- No browser role may write, even if the project has a broad permissive policy.
BEGIN;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('product-images','product-images',true,5242880,ARRAY['image/webp'])
ON CONFLICT(id) DO UPDATE SET public=true,file_size_limit=5242880,allowed_mime_types=ARRAY['image/webp'];
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='product_images_no_browser_insert') THEN
  CREATE POLICY product_images_no_browser_insert ON storage.objects AS RESTRICTIVE
   FOR INSERT TO anon,authenticated WITH CHECK (bucket_id <> 'product-images');
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='product_images_no_browser_update') THEN
  CREATE POLICY product_images_no_browser_update ON storage.objects AS RESTRICTIVE
   FOR UPDATE TO anon,authenticated USING (bucket_id <> 'product-images') WITH CHECK (bucket_id <> 'product-images');
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND policyname='product_images_no_browser_delete') THEN
  CREATE POLICY product_images_no_browser_delete ON storage.objects AS RESTRICTIVE
   FOR DELETE TO anon,authenticated USING (bucket_id <> 'product-images');
 END IF;
END $$;
-- Public image retrieval uses /storage/v1/object/public/product-images/<key>.
-- No objects SELECT/list policy is needed. service_role bypasses RLS server-side.
COMMIT;
