BEGIN;

-- Historical 0026 installations can have the P17 tables/guards without this
-- read projection. Restore the canonical projection without changing orders.
CREATE OR REPLACE FUNCTION p17_resolution_state(payment text, purchase text, delivery text, refund text, request text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN refund='REFUNDED' THEN 'REFUNDED'
    WHEN payment='PAID' AND delivery='DELIVERED' THEN 'RESOLVED_DELIVERED'
    WHEN request='PENDING_CONFIRMATION' OR refund='REFUND_PENDING' THEN 'REFUND_PENDING_CONFIRMATION'
    WHEN request='REVIEW' THEN 'REFUND_REVIEW'
    WHEN request='REQUESTED' THEN 'REFUND_REQUESTED'
    WHEN payment<>'PAID' THEN 'NONE'
    WHEN purchase='RECONCILING' THEN 'RECONCILING'
    WHEN purchase='PURCHASING' THEN 'SUPPLIER_UNKNOWN'
    ELSE 'NEEDS_REVIEW'
  END
$$;

COMMIT;
