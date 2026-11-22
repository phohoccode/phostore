BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DROP TRIGGER worker_jobs_notify_state_change ON worker_jobs;
CREATE TRIGGER worker_jobs_notify_state_change
AFTER UPDATE OF state, next_run_at ON worker_jobs
FOR EACH ROW WHEN (
  NEW.state IN ('QUEUED', 'RECONCILING')
  AND (OLD.state IS DISTINCT FROM NEW.state OR OLD.next_run_at IS DISTINCT FROM NEW.next_run_at)
)
EXECUTE FUNCTION notify_worker_job_change();

COMMIT;
