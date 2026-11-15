BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE public_catalog_rate_limits (
  bucket_start timestamptz NOT NULL,
  client_ip text NOT NULL CHECK (length(client_ip) BETWEEN 1 AND 128),
  request_count integer NOT NULL CHECK (request_count > 0),
  PRIMARY KEY (bucket_start, client_ip)
);
CREATE TABLE public_catalog_request_slots (
  slot_id integer PRIMARY KEY CHECK (slot_id BETWEEN 1 AND 16),
  lease_token uuid,
  leased_until timestamptz,
  CHECK ((lease_token IS NULL) = (leased_until IS NULL))
);
INSERT INTO public_catalog_request_slots(slot_id) SELECT generate_series(1,16);

ALTER TABLE public_catalog_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public_catalog_request_slots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public_catalog_rate_limits,public_catalog_request_slots FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON public_catalog_rate_limits,public_catalog_request_slots FROM anon;
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON public_catalog_rate_limits,public_catalog_request_slots FROM authenticated;
  END IF;
END $$;

COMMIT;
