-- Forward-only: independent observations never overwrite the owner's sellable intent.
ALTER TABLE supplier_products
  ADD COLUMN availability_checked_at timestamptz,
  ADD COLUMN availability_status text,
  ADD COLUMN availability_reason text,
  ADD COLUMN availability_source text,
  ADD COLUMN availability_stock_qty integer,
  ADD COLUMN availability_cost_vnd bigint;

CREATE TABLE recovery_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  event text NOT NULL DEFAULT 'PAID_RECOVERY',
  reason_code text NOT NULL,
  state text NOT NULL DEFAULT 'PENDING' CHECK(state IN ('PENDING','SENDING','SENT','UNKNOWN')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  last_error_code text,
  lease_token uuid,
  lease_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(order_id,event)
);
ALTER TABLE recovery_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON recovery_notifications FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON recovery_notifications FROM anon; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON recovery_notifications FROM authenticated; END IF;
END $$;
