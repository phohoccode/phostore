import type { PaymentView } from '@sumistore/contracts';
import type { PaymentRepository } from './payment-repository.js';
import { PaymentError, select } from './payment-shared.js';
import { releaseCanceledDiscounts } from './discounts.js';
export async function expireDue(repo: PaymentRepository) {
  return repo.tx(async (c) => {
    const rows = (
      await c.query(
        `${select} WHERE i.status IN ('CREATE_PENDING','CREATE_UNKNOWN','PENDING')
            AND i.cancellation_state='NONE'
            AND NOT (i.mode='LIVE' AND i.status IN ('CREATE_PENDING','CREATE_UNKNOWN'))
            AND o.payment_expires_at<=$1 FOR UPDATE OF i,o,p SKIP LOCKED LIMIT 100`,
        [repo.now()],
      )
    ).rows;
    if (rows.length) {
      const ids = rows.map((row) => String(row.id));
      const orderIds = rows.map((row) => String(row.order_id));
      const paymentIds = rows.map((row) => String(row.payment_id));
      const previousStatuses = rows.map((row) => String(row.status));
      await c.query("UPDATE payment_intents SET status='EXPIRED' WHERE id=ANY($1::uuid[])", [ids]);
      await c.query(
        "UPDATE orders SET payment_state='PAYMENT_EXPIRED' WHERE id=ANY($1::uuid[]) AND payment_state='PENDING_PAYMENT'",
        [orderIds],
      );
      await c.query(
        "UPDATE payments SET status='EXPIRED' WHERE id=ANY($1::uuid[]) AND status='PENDING'",
        [paymentIds],
      );
      await c.query(
        `INSERT INTO payment_events(intent_id,event_key,kind,previous_status,next_status,reference_hash)
         SELECT x.id,'expired:'||x.id,'EXPIRED',x.previous_status,'EXPIRED',NULL
         FROM unnest($1::uuid[],$2::text[]) AS x(id,previous_status)
         ON CONFLICT(event_key) DO NOTHING`,
        [ids, previousStatuses],
      );
      await c.query(
        `INSERT INTO payment_notifications(intent_id,status)
         SELECT id,'EXPIRED' FROM unnest($1::uuid[]) AS x(id)
         ON CONFLICT DO NOTHING`,
        [ids],
      );
    }
    await releaseCanceledDiscounts(c, repo.now());
    return rows.length;
  });
}

export async function status(
  repo: PaymentRepository,
  token: string,
  user: string,
): Promise<PaymentView> {
  repo.allow(user);
  await expireDue(repo);
  return repo.view(await repo.owned(token, user));
}

export async function websiteStatus(repo: PaymentRepository, token: string): Promise<PaymentView> {
  if (!repo.publicWebsitePaymentEnabled)
    throw new PaymentError('WEBSITE_CHECKOUT_UNAVAILABLE', 503);
  if (!/^[A-Za-z0-9_-]{24}$/.test(token)) throw new PaymentError('PAYMENT_NOT_FOUND', 404);
  await expireDue(repo);
  const row = (
    await repo.pool.query(`${select} WHERE i.callback_token=$1 AND i.sales_channel='WEBSITE'`, [
      token,
    ])
  ).rows[0];
  if (!row) throw new PaymentError('PAYMENT_NOT_FOUND', 404);
  return repo.view(row);
}

/**
 * Read the active website attempt for an owned order without accepting a
 * callback token from the browser. This is deliberately read-only: it runs
 * expiry reconciliation and returns the same authoritative PaymentView used
 * by the checkout page, but never creates or replaces an attempt.
 */
export async function websiteStatusForCustomerOrder(
  repo: PaymentRepository,
  publicCode: string,
  customerId: string,
): Promise<PaymentView> {
  if (!repo.publicWebsitePaymentEnabled)
    throw new PaymentError('WEBSITE_CHECKOUT_UNAVAILABLE', 503);
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(publicCode) || !/^[0-9a-f-]{36}$/i.test(customerId))
    throw new PaymentError('PAYMENT_NOT_FOUND', 404);
  await expireDue(repo);
  const row = (
    await repo.pool.query(
      `${select} WHERE o.public_code=$1 AND o.customer_id=$2::uuid AND i.sales_channel='WEBSITE' AND i.superseded_by IS NULL`,
      [publicCode, customerId],
    )
  ).rows[0];
  if (!row) throw new PaymentError('PAYMENT_NOT_FOUND', 404);
  return repo.view(row);
}

export async function qr(
  repo: PaymentRepository,
  token: string,
  user: string,
): Promise<string | null> {
  const r = await repo.owned(token, user);
  return r.status === 'PENDING' &&
    r.cancellation_state === 'NONE' &&
    r.create_outcome !== 'UNKNOWN' &&
    new Date(r.payment_expires_at) > repo.now() &&
    r.qr_payload
    ? String(r.qr_payload)
    : null;
}
