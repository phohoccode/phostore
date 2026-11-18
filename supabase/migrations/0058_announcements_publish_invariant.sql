BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

ALTER TABLE announcements
  ADD CONSTRAINT announcements_published_at_valid CHECK (status <> 'PUBLISHED' OR published_at IS NOT NULL);

COMMIT;
