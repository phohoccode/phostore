/** Exact local draft checksum, accepted only after structural verification.
 * The final hold recovery is always applied by forward migration 0047. */
export const CHECKOUT_DRAFT_CHECKSUM =
  '88cff3f902e19576c591328fa232a05630965750af124a0c434610507d079aee';

export const checkoutSchemaCompatibilitySql = `SELECT
  NOT EXISTS (
    SELECT 1 FROM (VALUES
      ('payment_intents','status_check_after'),
      ('checkout_request_keys','request_hash'),('checkout_request_keys','order_id'),
      ('checkout_stock_reservations','order_id'),('checkout_stock_reservations','supplier_product_id'),
      ('checkout_stock_reservations','quantity'),('checkout_stock_reservations','state'),('checkout_stock_reservations','consumed_at'),
      ('payment_receipt_reviews','event_key'),('payment_receipt_reviews','intent_id'),('payment_receipt_reviews','reason'),('payment_receipt_reviews','resolved_at'),
      ('payment_webhook_rate_limits','bucket_start'),('payment_webhook_rate_limits','client_ip'),('payment_webhook_rate_limits','request_count')
    ) AS required(table_name,column_name)
    WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns c WHERE c.table_schema=current_schema() AND c.table_name=required.table_name AND c.column_name=required.column_name)
  ) AND (SELECT count(*)=4 AND bool_and(relrowsecurity) FROM pg_class WHERE relnamespace=current_schema()::regnamespace
    AND relname IN ('checkout_request_keys','checkout_stock_reservations','payment_receipt_reviews','payment_webhook_rate_limits'))
  AND EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=to_regclass(format('%I.orders',current_schema())) AND tgname='checkout_stock_order_state' AND tgenabled='O')
  AND EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=to_regclass(format('%I.payment_intents',current_schema())) AND tgname='checkout_stock_intent_state' AND tgenabled='O')
  AS ok`;
