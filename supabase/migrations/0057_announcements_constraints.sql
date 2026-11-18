BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

CREATE OR REPLACE FUNCTION announcements_unique_placements(items text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT cardinality(items) = (SELECT count(DISTINCT item)::integer FROM unnest(items) AS item)
$$;
ALTER TABLE announcements DROP CONSTRAINT IF EXISTS announcements_placements_unique;
ALTER TABLE announcements ADD CONSTRAINT announcements_placements_unique CHECK (announcements_unique_placements(placements));

COMMIT;
