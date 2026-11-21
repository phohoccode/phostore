-- V2-only operational worker state. Apply manually after phase09 in staging.
-- This migration never touches V1 worker_jobs, queues or leases.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

CREATE TABLE api_v2_worker_leases (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  owner text NOT NULL DEFAULT 'V1' CHECK(owner IN ('V1','V2')),
  worker_id text,
  fencing_token uuid,
  lease_until timestamptz,
  heartbeat_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK((worker_id IS NULL)=(fencing_token IS NULL)),
  CHECK((worker_id IS NULL)=(lease_until IS NULL))
);
INSERT INTO api_v2_worker_leases(singleton,owner) VALUES(true,'V1');

CREATE TABLE api_v2_worker_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK(kind IN ('RECONCILIATION','MAINTENANCE')),
  dedupe_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'QUEUED'
    CHECK(status IN ('QUEUED','RUNNING','RETRY','SUCCEEDED','DEAD','REQUIRES_OWNER')),
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 1000),
  max_attempts integer NOT NULL DEFAULT 5 CHECK(max_attempts BETWEEN 1 AND 100),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_owner text,
  fencing_token uuid,
  lease_until timestamptz,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(payload)='object'),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK((status='RUNNING')=(lease_owner IS NOT NULL AND fencing_token IS NOT NULL AND lease_until IS NOT NULL)),
  CHECK(status<>'RUNNING' OR lease_until IS NOT NULL)
);
CREATE INDEX api_v2_worker_jobs_claim_idx
  ON api_v2_worker_jobs(status,available_at,created_at,id)
  WHERE status IN ('QUEUED','RETRY');

CREATE TABLE api_v2_worker_dead_letters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL UNIQUE REFERENCES api_v2_worker_jobs(id),
  kind text NOT NULL,
  payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
  reason text NOT NULL,
  attempts integer NOT NULL CHECK(attempts >= 1),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE api_v2_worker_reconciliation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_type text NOT NULL CHECK(aggregate_type IN ('PAYMENT','PURCHASE','DELIVERY')),
  aggregate_id uuid NOT NULL,
  state text NOT NULL DEFAULT 'OPEN' CHECK(state IN ('OPEN','IN_PROGRESS','RESOLVED','BLOCKED')),
  reason text NOT NULL,
  attempt_count integer NOT NULL DEFAULT 0 CHECK(attempt_count BETWEEN 0 AND 1000),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(aggregate_type,aggregate_id)
);
CREATE INDEX api_v2_worker_recon_due_idx
  ON api_v2_worker_reconciliation(state,next_attempt_at,created_at)
  WHERE state IN ('OPEN','IN_PROGRESS','BLOCKED');

ALTER TABLE api_v2_worker_leases ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_v2_worker_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_v2_worker_dead_letters ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_v2_worker_reconciliation ENABLE ROW LEVEL SECURITY;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['api_v2_worker_leases','api_v2_worker_jobs','api_v2_worker_dead_letters','api_v2_worker_reconciliation'] LOOP
    EXECUTE format('REVOKE ALL ON %I FROM PUBLIC',t);
    IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE ALL ON %I FROM anon',t); END IF;
    IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE ALL ON %I FROM authenticated',t); END IF;
  END LOOP;
END $$;
COMMIT;
