/** Uses the order, active intent and matching payment aliases o, i and p. */
export const walletPaymentEvidenceSql = `o.payment_method='WALLET'
  AND o.payment_provider='WALLET' AND o.sales_channel='WEBSITE'
  AND i.payment_provider='WALLET' AND i.sales_channel='WEBSITE'
  AND i.create_outcome='WALLET_PAID' AND i.order_code IS NULL AND i.superseded_by IS NULL
  AND p.provider='WALLET' AND p.payos_order_code IS NULL
  AND EXISTS(SELECT 1 FROM wallet_ledger_entries l
    WHERE l.source_type='ORDER' AND l.source_id=o.id AND l.customer_id=o.customer_id
      AND l.operation_type='WALLET_PAYMENT' AND l.direction='DEBIT'
      AND l.amount_vnd=p.amount_vnd AND l.balance_before_vnd-l.balance_after_vnd=l.amount_vnd)`;
