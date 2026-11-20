BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

ALTER TABLE telegram_navigation_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_navigation_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_navigation_updates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON telegram_navigation_sessions,telegram_navigation_messages,telegram_navigation_updates FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON telegram_navigation_sessions,telegram_navigation_messages,telegram_navigation_updates FROM anon;
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON telegram_navigation_sessions,telegram_navigation_messages,telegram_navigation_updates FROM authenticated;
  END IF;
END $$;
COMMIT;
