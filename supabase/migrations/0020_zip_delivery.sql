BEGIN;
ALTER TABLE store_products ADD COLUMN usage_instructions text CHECK(length(usage_instructions)<=10000);
ALTER TABLE store_products ADD COLUMN warranty_policy text CHECK(length(warranty_policy)<=10000);
-- Existing orders retain P08, including orders without a fulfillment yet.
ALTER TABLE orders ADD COLUMN delivery_format text NOT NULL DEFAULT 'P08' CHECK(delivery_format IN ('P08','ZIP_V1'));
ALTER TABLE orders ALTER COLUMN delivery_format SET DEFAULT 'ZIP_V1';
ALTER TABLE orders ADD COLUMN delivery_metadata_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE fulfillment_delivery_parts ADD COLUMN part_kind text NOT NULL DEFAULT 'LEGACY' CHECK(part_kind IN ('LEGACY','PRODUCT_INFO_MESSAGE','CREDENTIAL_ZIP_DOCUMENT'));
CREATE FUNCTION snapshot_zip_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
  IF ROW(NEW.delivery_format,NEW.delivery_metadata_snapshot) IS DISTINCT FROM ROW(OLD.delivery_format,OLD.delivery_metadata_snapshot) THEN
   RAISE EXCEPTION 'DELIVERY_SNAPSHOT_IMMUTABLE';
  END IF;
 ELSE
  SELECT jsonb_strip_nulls(jsonb_build_object(
   'description',CASE WHEN EXISTS(SELECT 1 FROM audit_logs a WHERE a.aggregate_id=s.id AND a.action='STORE_PRODUCT_UPDATED' AND (a.metadata->'fields') ? 'description') THEN s.display_description END,
   'instructions',s.usage_instructions,'warranty',s.warranty_policy))
  INTO NEW.delivery_metadata_snapshot FROM store_products s WHERE s.id=NEW.store_product_id;
  NEW.delivery_metadata_snapshot := COALESCE(NEW.delivery_metadata_snapshot,'{}'::jsonb);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER orders_zip_snapshot BEFORE INSERT OR UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION snapshot_zip_delivery();
COMMIT;
