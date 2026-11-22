import type { PoolClient } from 'pg';
import type { Row } from './fulfillment-types.js';
import type { FulfillmentRepository } from './fulfillment-repository.js';
import { digest, FulfillmentError } from './read.js';
import { CustomerRepository } from '@sumistore/customer';
import { walletPaymentEvidenceSql } from './wallet-payment-evidence.js';

/** Eligibility requires a verified payment receipt, not merely a PAID state. */
export async function canStartPurchase(
  repo: FulfillmentRepository,
  c: PoolClient,
  orderId: string,
): Promise<Row> {
  const authJoin =
    repo.options.mode === 'TEST'
      ? `JOIN synthetic_purchase_authorizations a ON a.order_id=o.id AND a.fixture_tag='P05_SYNTHETIC_V1'`
      : '';
  const r = (
    await c.query(
      `SELECT o.*,so.product_type AS supplier_product_type,so.metadata AS supplier_product_metadata,i.product_token,i.status intent_status,i.order_code,i.mode intent_mode,p.id payment_id,p.amount_vnd,p.status provider_status,p.currency,p.provider_transaction_id,p.provider_event_id,p.payos_payment_link_id,c.telegram_user_id FROM orders o LEFT JOIN supplier_offers so ON so.id=o.supplier_offer_id JOIN payment_intents i ON i.order_id=o.id AND i.superseded_by IS NULL JOIN payments p ON p.id=i.payment_id AND p.order_id=o.id JOIN customers c ON c.id=o.customer_id ${authJoin} WHERE o.id=$1 FOR UPDATE OF o,i,p`,
      [orderId],
    )
  ).rows[0];
  if (
    !r ||
    r.payment_mode !== repo.options.mode ||
    (repo.options.mode === 'TEST'
      ? r.sales_channel !== 'TELEGRAM_QR'
      : !['TELEGRAM_QR', 'WEBSITE'].includes(r.sales_channel)) ||
    r.payment_currency !== 'VND' ||
    r.payment_state !== 'PAID' ||
    r.intent_status !== 'PAID' ||
    r.provider_status !== 'PAID' ||
    r.currency !== 'VND' ||
    r.refund_state !== 'NONE' ||
    r.purchase_state !== 'NOT_QUEUED' ||
    (r.sales_channel === 'WEBSITE'
      ? r.owner_telegram_snapshot !== `web:${digest(String(r.customer_id)).slice(0, 48)}`
      : r.owner_telegram_snapshot !== r.telegram_user_id) ||
    (repo.options.mode === 'TEST' &&
      !repo.options.testOwnerIds!.includes(r.owner_telegram_snapshot)) ||
    String(r.amount_vnd) !== String(r.total_snapshot_vnd) ||
    r.quantity < 1 ||
    r.quantity > 100 ||
    r.intent_mode !== repo.options.mode
  )
    throw new FulfillmentError('PURCHASE_INELIGIBLE');
  if (
    (r.sales_channel === 'WEBSITE'
      ? !/^web:[a-f0-9]{48}$/.test(r.owner_telegram_snapshot)
      : !/^[1-9][0-9]{0,15}$/.test(r.owner_telegram_snapshot)) ||
    !/^[A-Za-z0-9_-]{1,200}$/.test(r.supplier_product_snapshot ?? '') ||
    !Number.isSafeInteger(Number(r.cost_price_snapshot_vnd)) ||
    Number(r.cost_price_snapshot_vnd) <= 0 ||
    !Number.isSafeInteger(Number(r.cost_price_snapshot_vnd) * r.quantity)
  )
    throw new FulfillmentError('INVALID_PURCHASE_SNAPSHOT');
  if (
    repo.options.mode === 'LIVE' &&
    !(
      await c.query(
        `SELECT 1 FROM fulfillment_runtime_control WHERE singleton AND ($2::timestamptz>=cutover_at OR EXISTS(SELECT 1 FROM fulfillment_backlog_authorizations WHERE order_id=$1)) AND NOT EXISTS(SELECT 1 FROM synthetic_purchase_authorizations WHERE order_id=$1)`,
        [orderId, r.created_at],
      )
    ).rowCount
  )
    throw new FulfillmentError('BACKLOG_NOT_AUTHORIZED');
  const receipt = r.payment_provider === 'WALLET'
    ? (await c.query(
        `SELECT 1 FROM orders o JOIN payment_intents i ON i.order_id=o.id
         JOIN payments p ON p.id=i.payment_id AND p.order_id=o.id
         WHERE o.id=$1 AND p.id=$2 AND ${walletPaymentEvidenceSql}`,
        [orderId, r.payment_id],
      )).rows[0]
    : (
    await c.query(
      `SELECT e.id FROM payment_event_inbox e JOIN payment_events a ON a.event_key=e.event_key AND a.kind='WEBHOOK_PAID' AND a.reference_hash=$5 WHERE e.event_key=$1 AND e.source='WEBHOOK' AND e.signature_verified=true AND e.remote_status='PAID' AND e.result='PAID' AND e.processed_at IS NOT NULL AND e.order_code=$2 AND e.link_id=$3 AND e.reference=$4 AND e.amount=$6 AND e.currency='VND' AND e.mode=$7`,
      [
        r.provider_event_id,
        r.order_code,
        r.payos_payment_link_id,
        r.provider_transaction_id,
        digest(String(r.provider_transaction_id)),
        r.total_snapshot_vnd,
        repo.options.mode,
      ],
    )
  ).rows[0];
  if (!receipt) throw new FulfillmentError('VERIFIED_PAYMENT_RECEIPT_REQUIRED');
  if (
    (
      await c.query(
        "SELECT 1 FROM payment_notifications n JOIN payment_intents i ON i.id=n.intent_id WHERE i.order_id=$1 AND n.status='PAYMENT_REVIEW' UNION ALL SELECT 1 FROM supplier_purchases WHERE order_id=$1",
        [orderId],
      )
    ).rowCount
  )
    throw new FulfillmentError('PRIOR_OR_UNRESOLVED_PURCHASE');
  const snapshot =
    repo.options.mode === 'TEST'
      ? await new CustomerRepository(c, repo.options.customer).checkoutSnapshot(r.product_token)
      : null;
  if (
    repo.options.mode === 'TEST' &&
    (!snapshot ||
      snapshot.supplierProductId !== r.supplier_product_snapshot ||
      snapshot.title !== r.product_title_snapshot ||
      snapshot.version !== r.product_version_snapshot ||
      String(snapshot.unitPriceVnd) !== String(r.sale_price_snapshot_vnd) ||
      String(snapshot.costVnd) !== String(r.cost_price_snapshot_vnd) ||
      snapshot.costVnd <= 0)
  )
    throw new FulfillmentError('PRODUCT_GUARD_CHANGED');
  repo.providerFor(r.supplier_id);
  const purchasePolicy = repo.purchasePolicyFor(r.supplier_id);
  if (!purchasePolicy.purchaseEnabled)
    throw new FulfillmentError('SUPPLIER_PURCHASE_POLICY_UNDECLARED');
  const supplier = (await c.query('SELECT status FROM suppliers WHERE id=$1', [r.supplier_id]))
    .rows[0];
  if (supplier?.status !== 'ENABLED') throw new FulfillmentError('SUPPLIER_DISABLED');
  await repo
    .purchaseAdapterFor(r.supplier_id)
    .assertEligible({ repo, client: c, order: r, policy: purchasePolicy });
  if (
    purchasePolicy.requiresApproval &&
    (r.supplier_purchase_snapshot?.approved !== true ||
      r.supplier_purchase_snapshot?.currency !== 'VND')
  )
    throw new FulfillmentError(
      purchasePolicy.purchaseDisabledReason ?? 'SUPPLIER_PURCHASE_DISABLED',
    );
  return r;
}
