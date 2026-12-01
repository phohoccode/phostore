import type { PoolClient } from 'pg';
import type { PurchaseInputs } from '@sumistore/contracts';
import type { PaymentRepository } from './payment-repository.js';
import { PaymentError, type Row, hash, select, websiteCheckoutOwner } from './payment-shared.js';

export type CheckoutIdempotencyContext = {
  idempotencyKey: string;
  requestHash: string;
  requestSelect: string;
  requestValues: [string[], string[], string, string | null];
  sameInput: (row: Row) => boolean;
};

/** Derives canonical and legacy idempotency keys plus input matching for checkout reuse. */
export function buildCheckoutIdempotencyContext(input: {
  repo: PaymentRepository;
  user: string;
  originalUser: string;
  productToken: string;
  originalReference: string;
  checkoutKey: string;
  customerId?: string | undefined;
  paymentMethod: 'PAYOS_QR' | 'WALLET';
  discountCode?: string | undefined;
  canonicalInputs: PurchaseInputs | undefined;
  inputFingerprint: string;
}): CheckoutIdempotencyContext {
  const {
    repo,
    user,
    originalUser,
    productToken,
    originalReference,
    checkoutKey,
    customerId,
    paymentMethod,
    discountCode,
    canonicalInputs,
    inputFingerprint,
  } = input;

  const sameInput = (row: Row) =>
    (row.payment_method ?? 'PAYOS_QR') === paymentMethod &&
    (row.discount_snapshot?.code ?? null) === (discountCode ?? null) &&
    (row.supplier_purchase_snapshot?.version === 2
      ? row.supplier_purchase_snapshot.inputFingerprint === inputFingerprint
      : !canonicalInputs || Object.keys(canonicalInputs).length === 0);

  const idempotencyKey = hash(
    `checkout:${repo.mode()}:${repo.channel()}:${user}:${productToken}:${checkoutKey}`,
  );
  const requestHash = hash(
    `checkout-request:v1:${repo.mode()}:${repo.channel()}:${user}:${checkoutKey}`,
  );
  const legacyKeys = [
    ...new Set([
      originalUser,
      user,
      ...(customerId ? [websiteCheckoutOwner(`${customerId}:${checkoutKey}`)] : []),
    ]),
  ].flatMap((owner) =>
    [originalReference, productToken].map((reference) =>
      hash(`checkout:${repo.mode()}:${repo.channel()}:${owner}:${reference}:${checkoutKey}`),
    ),
  );
  const requestSelect = `${select} WHERE i.superseded_by IS NULL AND
      (EXISTS(SELECT 1 FROM checkout_request_keys k WHERE k.order_id=o.id AND k.request_hash=ANY($1::text[]))
       OR (i.idempotency_key=ANY($2::text[]) AND (o.owner_telegram_snapshot=$3 OR o.customer_id=$4::uuid))) LIMIT 1`;
  const requestHashes = [
    requestHash,
    ...(['PAYOS_QR', 'WALLET'] as const).map((method) =>
      hash(`checkout-request:v2:${method}:${repo.mode()}:${repo.channel()}:${user}:${checkoutKey}`),
    ),
  ];

  return {
    idempotencyKey,
    requestHash,
    requestSelect,
    requestValues: [requestHashes, legacyKeys, user, customerId ?? null],
    sameInput,
  };
}

export function assertMatchingCheckoutRow(
  row: Row,
  paymentMethod: 'PAYOS_QR' | 'WALLET',
  quantity: number,
  productToken: string,
  sameInput: (row: Row) => boolean,
): void {
  if (
    String(row.payment_method ?? 'PAYOS_QR') !== paymentMethod ||
    row.quantity !== quantity ||
    String(row.store_product_id) !== productToken ||
    !sameInput(row)
  ) {
    throw new PaymentError('CHECKOUT_CONFLICT', 409);
  }
}

/** Finds a reusable unresolved or active checkout row inside an already locked transaction. */
export async function findReusableCheckoutInTx(input: {
  c: PoolClient;
  repo: PaymentRepository;
  ctx: CheckoutIdempotencyContext;
  user: string;
  productToken: string;
  customerId?: string | undefined;
  quantity: number;
  paymentMethod: 'PAYOS_QR' | 'WALLET';
}): Promise<Row | null> {
  const { c, repo, ctx, user, productToken, customerId, quantity, paymentMethod } = input;
  const existing = (await c.query(ctx.requestSelect, ctx.requestValues)).rows[0];
  if (existing) {
    assertMatchingCheckoutRow(existing, paymentMethod, quantity, productToken, ctx.sameInput);
    return existing;
  }
  if (repo.mode() !== 'LIVE') return null;

  const unresolved = (
    await c.query(
      `${select} WHERE (o.owner_telegram_snapshot=$1 OR o.customer_id=$4::uuid)
       AND o.store_product_id=$2::uuid AND i.mode=$3 AND i.superseded_by IS NULL
       AND (i.status IN ('CREATE_UNKNOWN','PAYMENT_REVIEW')
         OR (i.status='CREATE_PENDING' AND o.payment_expires_at<=$5)
         OR (i.status='PENDING' AND i.cancellation_state<>'NONE')) LIMIT 1`,
      [user, productToken, repo.mode(), customerId ?? null, repo.now()],
    )
  ).rows[0];
  if (unresolved) {
    if (
      String(unresolved.payment_method ?? 'PAYOS_QR') !== paymentMethod ||
      unresolved.quantity !== quantity ||
      unresolved.cancellation_state !== 'NONE' ||
      !ctx.sameInput(unresolved)
    )
      throw new PaymentError('PAYMENT_RECONCILIATION_REQUIRED', 409);
    await c.query(
      'INSERT INTO checkout_request_keys(request_hash,order_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
      [ctx.requestHash, unresolved.order_id],
    );
    return unresolved;
  }

  const active = (
    await c.query(
      `${select} WHERE (o.owner_telegram_snapshot=$1 OR o.customer_id=$6::uuid) AND o.store_product_id=$2::uuid AND i.mode=$3 AND i.sales_channel=$4 AND i.superseded_by IS NULL AND
          i.status IN ('CREATE_PENDING','PENDING') AND i.cancellation_state='NONE' AND o.payment_expires_at>$5
          ORDER BY i.created_at DESC LIMIT 1`,
      [user, productToken, repo.mode(), repo.channel(), repo.now(), customerId ?? null],
    )
  ).rows[0];
  if (active) {
    if (String(active.payment_method ?? 'PAYOS_QR') !== paymentMethod)
      throw new PaymentError('CHECKOUT_CONFLICT', 409);
    if (active.quantity !== quantity) throw new PaymentError('ACTIVE_ORDER_DIFFERENT_QUANTITY');
    if (!ctx.sameInput(active)) throw new PaymentError('CHECKOUT_CONFLICT', 409);
    await c.query(
      'INSERT INTO checkout_request_keys(request_hash,order_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
      [ctx.requestHash, active.order_id],
    );
    return active;
  }

  // A cancellation request is a different safety fence: the original payment may still settle.
  const canceling = (
    await c.query(
      `${select} WHERE o.owner_telegram_snapshot=$1 AND i.product_token=$2 AND i.mode=$3 AND i.sales_channel=$4 AND i.superseded_by IS NULL
         AND i.status='PENDING' AND i.cancellation_state<>'NONE'
         ORDER BY i.created_at DESC LIMIT 1`,
      [user, productToken, repo.mode(), repo.channel()],
    )
  ).rows[0];
  if (canceling) throw new PaymentError('PAYMENT_RECONCILIATION_REQUIRED', 409);

  return null;
}
