BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE catalog_cache_revision (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision uuid NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO catalog_cache_revision DEFAULT VALUES;
CREATE TABLE catalog_cache_changes (transaction_id xid8 PRIMARY KEY);
ALTER TABLE catalog_cache_revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog_cache_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON catalog_cache_revision, catalog_cache_changes FROM PUBLIC;

-- Queue one change per writer transaction. Serialize revision updates at
-- commit, after the existing catalog writes have finished acquiring locks.
CREATE FUNCTION queue_catalog_cache_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  EXECUTE format('INSERT INTO %I.catalog_cache_changes VALUES ($1) ON CONFLICT DO NOTHING', TG_TABLE_SCHEMA)
    USING pg_current_xact_id();
  RETURN NULL;
END;
$$;

CREATE FUNCTION commit_catalog_cache_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  EXECUTE format('UPDATE %I.catalog_cache_revision SET revision = gen_random_uuid() WHERE singleton', TG_TABLE_SCHEMA);
  EXECUTE format('DELETE FROM %I.catalog_cache_changes WHERE transaction_id = $1', TG_TABLE_SCHEMA)
    USING NEW.transaction_id;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER catalog_cache_commit AFTER INSERT ON catalog_cache_changes
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION commit_catalog_cache_change();

DO $$ DECLARE relation text; BEGIN
  FOREACH relation IN ARRAY ARRAY[
    'categories', 'store_products', 'supplier_products', 'supplier_offers', 'suppliers',
    'canboso_purchase_control', 'vuavia_purchase_control'
  ] LOOP
    EXECUTE format('CREATE TRIGGER catalog_cache_changed AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON %I
      FOR EACH STATEMENT EXECUTE FUNCTION queue_catalog_cache_change()', relation);
  END LOOP;
END $$;

CREATE TRIGGER catalog_cache_approval_insert AFTER INSERT ON audit_logs FOR EACH ROW
WHEN (NEW.action = 'STORE_PRODUCT_UPDATED') EXECUTE FUNCTION queue_catalog_cache_change();
CREATE TRIGGER catalog_cache_approval_delete AFTER DELETE ON audit_logs FOR EACH ROW
WHEN (OLD.action = 'STORE_PRODUCT_UPDATED') EXECUTE FUNCTION queue_catalog_cache_change();
CREATE TRIGGER catalog_cache_approval_update AFTER UPDATE ON audit_logs FOR EACH ROW
WHEN (OLD.action = 'STORE_PRODUCT_UPDATED' OR NEW.action = 'STORE_PRODUCT_UPDATED')
EXECUTE FUNCTION queue_catalog_cache_change();
CREATE TRIGGER catalog_cache_approval_truncate AFTER TRUNCATE ON audit_logs FOR EACH STATEMENT
EXECUTE FUNCTION queue_catalog_cache_change();
REVOKE ALL ON FUNCTION queue_catalog_cache_change(), commit_catalog_cache_change() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON catalog_cache_revision, catalog_cache_changes FROM %I', api_role);
    EXECUTE format('REVOKE ALL ON FUNCTION queue_catalog_cache_change(), commit_catalog_cache_change() FROM %I', api_role);
  END LOOP;
END $$;

COMMIT;
