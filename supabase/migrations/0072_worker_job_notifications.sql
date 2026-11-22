BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- NOTIFY delivery is commit-ordered and carries no job or order data. Redis
-- remains a best-effort wake-up channel while worker_jobs stays durable.
CREATE FUNCTION notify_worker_job_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM pg_notify('phostore_worker_jobs', 'wake');
  RETURN NULL;
END;
$$;

CREATE TRIGGER worker_jobs_notify_insert
AFTER INSERT ON worker_jobs
FOR EACH ROW EXECUTE FUNCTION notify_worker_job_change();

CREATE TRIGGER worker_jobs_notify_state_change
AFTER UPDATE OF state, next_run_at ON worker_jobs
FOR EACH ROW WHEN (OLD.state IS DISTINCT FROM NEW.state OR OLD.next_run_at IS DISTINCT FROM NEW.next_run_at)
EXECUTE FUNCTION notify_worker_job_change();

REVOKE ALL ON FUNCTION notify_worker_job_change() FROM PUBLIC;

COMMIT;
