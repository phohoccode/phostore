BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- Repair Vuavia categories previously deactivated before sync-persistence excluded
-- vuavia:% or before VuaviaReadService reset active=true on upsert conflict.
UPDATE categories
SET active = true,
    updated_at = clock_timestamp()
WHERE supplier_category_id LIKE 'vuavia:%'
  AND active = false;

COMMIT;
