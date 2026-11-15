import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import pino from 'pino';
import { isolatedTestDatabase } from '@sumistore/database';
import { PaymentEngine } from '@sumistore/payments';
import { DisabledQrPayosPort } from '@sumistore/payos';
import { FulfillmentReadRepository } from '@sumistore/fulfillment';
import { AdminReadRepository } from './admin-read-model.js';
import { OrderResolutionService } from './order-resolution.js';
import { createApi } from './server.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;

before(async () => {
  db = await isolatedTestDatabase();
});

after(async () => {
  await db?.close();
});

function createCapturingLogger() {
  const records: Array<Record<string, unknown>> = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      for (const line of String(chunk).split(/\r?\n/)) {
        if (!line.trim()) continue;
        try {
          records.push(JSON.parse(line) as Record<string, unknown>);
        } catch {
          // Ignore non-JSON log lines
        }
      }
      callback();
    },
  });
  return {
    logger: pino({ level: 'info' }, stream),
    records,
  };
}

function buildTestApi(logger = pino({ level: 'silent' })) {
  const payments = new PaymentEngine(db.pool, new DisabledQrPayosPort(), {
    enabled: false,
    testMode: false,
    botTestMode: false,
    testUserIds: [],
    mode: 'LIVE',
    channel: 'WEBSITE',
    customer: { callbackSecret: 'operational-sync-test-secret-at-least-32-chars', maxAgeSeconds: 60 },
  });

  return createApi({
    logger,
    payments,
    fulfillment: new FulfillmentReadRepository(db.pool),
    orderResolution: new OrderResolutionService(db.pool),
    adminRead: new AdminReadRepository(db.pool, 60),
    verifyAdmin: async (request) => {
      if (request.headers.authorization === 'Bearer owner-token') {
        return { subject: 'owner:test', role: 'owner' };
      }
      if (request.headers.authorization === 'Bearer admin-token') {
        return { subject: 'admin:test', role: 'admin' };
      }
      return null;
    },
  });
}

test('admin operational triad: real payments KPI/reconciliation, fulfillment attention/guidance, cross-route order sync & redaction', async (t) => {
  const { logger, records } = createCapturingLogger();
  const app = buildTestApi(logger);

  const customerId = randomUUID();
  const supplierProductExt = `SUP-${randomUUID().slice(0, 8)}`;
  const rawTelegramId = '8844229911';

  await db.pool.query(
    `INSERT INTO customers(id, telegram_user_id, telegram_first_name, telegram_last_name, telegram_username, telegram_profile_updated_at)
     VALUES($1, $2, 'Minh', 'Anh', 'minhanh_qa', now())`,
    [customerId, rawTelegramId],
  );

  const supplierProductRowId = (
    await db.pool.query(
      "INSERT INTO supplier_products(supplier_product_id, name, cost_price_vnd, stock_qty, stock_status, supplier_active, synced_at) VALUES($1, 'Cursor Pro Supplier', 80000, 10, 'IN_STOCK', true, now()) RETURNING id",
      [supplierProductExt],
    )
  ).rows[0]!.id as string;

  const productId = (
    await db.pool.query(
      "INSERT INTO store_products(supplier_product_id, display_name) VALUES($1, 'Cursor Pro 1M') RETURNING id",
      [supplierProductRowId],
    )
  ).rows[0]!.id as string;

  async function seedOrder(opts: {
    publicCode: string;
    quantity?: number;
    price?: number;
    paymentState?: string;
    purchaseState?: string;
    fulfillmentState?: string;
    refundState?: string;
    updatedAtSql?: string;
  }): Promise<string> {
    const qty = opts.quantity ?? 1;
    const price = opts.price ?? 100000;
    const total = qty * price;
    const id = (
      await db.pool.query(
        `INSERT INTO orders(
           public_code, customer_id, store_product_id, supplier_product_snapshot,
           product_title_snapshot, product_version_snapshot, effective_sellable_snapshot,
           owner_telegram_snapshot, quantity, sale_price_snapshot_vnd, total_snapshot_vnd,
           sales_channel, payment_provider, payment_currency, payment_expires_at,
           payment_mode, payment_state, purchase_state, fulfillment_state, refund_state,
           updated_at
         )
         VALUES($1, $2, $3, $4, 'Cursor Pro 1M', 1, true, $5, $6, $7, $8,
                'TELEGRAM_QR', 'PAYOS', 'VND', now() + interval '15 minutes',
                'LIVE', $9, $10, $11, $12, ${opts.updatedAtSql ?? 'now()'})
         RETURNING id`,
        [
          opts.publicCode,
          customerId,
          productId,
          supplierProductExt,
          rawTelegramId,
          qty,
          price,
          total,
          opts.paymentState ?? 'PENDING_PAYMENT',
          opts.purchaseState ?? 'NOT_QUEUED',
          opts.fulfillmentState ?? 'NOT_READY',
          opts.refundState ?? 'NONE',
        ],
      )
    ).rows[0]!.id as string;
    return id;
  }

  async function seedPaymentIntent(opts: {
    orderId: string;
    status: string;
    orderCode: number;
    amountVnd?: number;
    linkId?: string | null;
    callbackToken?: string;
    providerTxId?: string | null;
    providerEventId?: string | null;
    paidAt?: boolean;
  }): Promise<string> {
    const paymentId = randomUUID();
    const mappedPaymentStatus =
      opts.status === 'PAID'
        ? 'PAID'
        : opts.status === 'EXPIRED'
          ? 'EXPIRED'
          : opts.status === 'CANCELED' || opts.status === 'FAILED'
            ? 'CANCELLED'
            : opts.status === 'PAYMENT_REVIEW'
              ? 'MISMATCH'
              : 'PENDING';
    await db.pool.query(
      `INSERT INTO payments(
         id, order_id, provider, payos_order_code, payos_payment_link_id,
         provider_transaction_id, provider_event_id, amount_vnd, currency, status, received_at
       )
       VALUES($1, $2, 'PAYOS', $3, $4, $5, $6, $7, 'VND', $8, $9)`,
      [
        paymentId,
        opts.orderId,
        opts.orderCode,
        opts.linkId ?? `plink_${randomUUID().slice(0, 8)}`,
        opts.providerTxId ?? null,
        opts.providerEventId ?? null,
        opts.amountVnd ?? 100000,
        mappedPaymentStatus,
        opts.paidAt ? new Date().toISOString() : null,
      ],
    );

    const intentId = (
      await db.pool.query(
        `INSERT INTO payment_intents(
           order_id, payment_id, idempotency_key, callback_token, product_token,
           status, mode, sales_channel, payment_provider, currency, order_code
         )
         VALUES($1, $2, $3, $4, 'prod_tok', $5, 'LIVE', 'TELEGRAM_QR', 'PAYOS', 'VND', $6)
         RETURNING id`,
        [
          opts.orderId,
          paymentId,
          `idem-${randomUUID()}`,
          opts.callbackToken ?? `cb-${randomUUID()}`,
          opts.status,
          opts.orderCode,
        ],
      )
    ).rows[0]!.id as string;
    return intentId;
  }

  // 1. Pending payment states (PENDING qty 2 * 50k = 100k, CREATE_PENDING 1 * 75k = 75k, CREATE_UNKNOWN 1 * 25k = 25k)
  const ordPending = await seedOrder({ publicCode: 'SS-P-1', quantity: 2, price: 50000 });
  await seedPaymentIntent({ orderId: ordPending, status: 'PENDING', orderCode: 710001, amountVnd: 100000 });

  const ordCreatePending = await seedOrder({ publicCode: 'SS-P-2', quantity: 1, price: 75000 });
  await seedPaymentIntent({ orderId: ordCreatePending, status: 'CREATE_PENDING', orderCode: 710002, amountVnd: 75000 });

  const ordCreateUnknown = await seedOrder({ publicCode: 'SS-P-3', quantity: 1, price: 25000 });
  await seedPaymentIntent({ orderId: ordCreateUnknown, status: 'CREATE_UNKNOWN', orderCode: 710003, amountVnd: 25000 });

  // 2. EXPIRED and CANCELED payments
  const ordExpired = await seedOrder({
    publicCode: 'SS-EXP-1',
    price: 40000,
    paymentState: 'PAYMENT_EXPIRED',
  });
  await seedPaymentIntent({ orderId: ordExpired, status: 'EXPIRED', orderCode: 710004, amountVnd: 40000 });

  const ordCanceled = await seedOrder({
    publicCode: 'SS-CAN-1',
    price: 40000,
    paymentState: 'PAYMENT_EXPIRED',
  });
  await seedPaymentIntent({ orderId: ordCanceled, status: 'CANCELED', orderCode: 710005, amountVnd: 40000 });

  // 3. PAYMENT_REVIEW payment (with inbox signature_verified=true, real payos_payment_link_id != callback_token, raw provider_transaction_id)
  const ordPayReview = await seedOrder({
    publicCode: 'SS-REV-1',
    price: 120000,
    paymentState: 'PAYMENT_MISMATCH',
  });
  const inboxEventKey = `inbox-${randomUUID()}`;
  const payReviewIntentId = await seedPaymentIntent({
    orderId: ordPayReview,
    status: 'PAYMENT_REVIEW',
    orderCode: 710006,
    amountVnd: 120000,
    linkId: 'plink_real_review_710006',
    callbackToken: 'SECRET_CALLBACK_TOKEN_DO_NOT_LEAK',
    providerTxId: 'RAW_PROVIDER_TX_SECRET_999',
    providerEventId: inboxEventKey,
  });
  await db.pool.query(
    `INSERT INTO payment_event_inbox(event_key, source, order_code, link_id, reference, amount, currency, remote_status, mode, signature_verified, processed_at, intent_id)
     VALUES($1, 'WEBHOOK', 710006, 'plink_real_review_710006', 'RAW_PROVIDER_TX_SECRET_999', 120000, 'VND', 'PAID', 'LIVE', true, now(), $2)`,
    [inboxEventKey, payReviewIntentId],
  );
  await db.pool.query(
    `INSERT INTO payment_events(intent_id, event_key, kind, previous_status, next_status, reference_hash)
     VALUES($1, $2, 'PAYMENT_LINK_CREATED', NULL, 'PENDING', NULL),
           ($1, $3, 'AMOUNT_MISMATCH', 'PENDING', 'PAYMENT_REVIEW', 'tx_hash_mismatch')`,
    [payReviewIntentId, `ev-${randomUUID()}`, `ev-${randomUUID()}`],
  );

  // 4. Three FAILED payment_intents:
  //    a) Unclosed FAILED -> MUST appear in /payments/reconciliation & reviewCount
  const ordFailedOpen = await seedOrder({ publicCode: 'SS-FAIL-OPEN', price: 90000 });
  const failedOpenIntentId = await seedPaymentIntent({
    orderId: ordFailedOpen,
    status: 'FAILED',
    orderCode: 710007,
  });
  await db.pool.query(
    `INSERT INTO payment_events(intent_id, event_key, kind, previous_status, next_status, reference_hash)
     VALUES($1, $2, 'CREATE_FAILURE_TERMINAL', 'CREATE_PENDING', 'FAILED', NULL)`,
    [failedOpenIntentId, `ev-${randomUUID()}`],
  );

  //    b) Closed FAILED (reconciliation_cases.status = 'RESOLVED') -> MUST BE EXCLUDED from reviewCount & inbox
  const ordFailedResolved = await seedOrder({ publicCode: 'SS-FAIL-CLOSED', price: 90000 });
  await seedPaymentIntent({ orderId: ordFailedResolved, status: 'FAILED', orderCode: 710008 });
  await db.pool.query(
    `INSERT INTO reconciliation_cases(order_id, reason_code, status) VALUES($1, 'PROVIDER_FAILED', 'RESOLVED')`,
    [ordFailedResolved],
  );

  //    c) Refunded FAILED (orders.refund_state = 'REFUNDED', order paid via another intent? use separate paid order vs single order constraint:
  //       remember 0003 allows refund_state='REFUNDED' when payment_state='PAID') -> EXCLUDED from reviewCount & inbox
  const ordFailedRefunded = await seedOrder({
    publicCode: 'SS-FAIL-REFUND',
    price: 90000,
    paymentState: 'PAID',
    purchaseState: 'PURCHASE_FAILED',
    refundState: 'REFUNDED',
  });
  await seedPaymentIntent({ orderId: ordFailedRefunded, status: 'FAILED', orderCode: 710009 });

  const cipher = Buffer.from('synthetic-encrypted-payload');
  const nonce = Buffer.alloc(12, 1);
  const authTag = Buffer.alloc(16, 2);

  // 5. Fulfillment test scenarios (all PAID):
  //    a) DELIVERED order with PAID intent & delivery_attempts outcome=DELIVERED
  const ordDelivered = await seedOrder({
    publicCode: 'SS-DELIV-1',
    price: 150000,
    paymentState: 'PAID',
    purchaseState: 'PURCHASED',
    fulfillmentState: 'DELIVERED',
  });
  const deliveredIntentId = await seedPaymentIntent({
    orderId: ordDelivered,
    status: 'PAID',
    orderCode: 710010,
    amountVnd: 150000,
    providerTxId: 'RAW_TX_DELIVERED_710010',
    providerEventId: `missing-inbox-${randomUUID()}`,
    paidAt: true,
  });
  const fulfillDeliveredId = (
    await db.pool.query(
      `INSERT INTO fulfillments(order_id, ciphertext, nonce, auth_tag, key_version, state, updated_at,owner_telegram_snapshot,supplier_order_code_private)
       VALUES($1, $2, $3, $4, 'v1', 'DELIVERED', '2026-11-10T09:30:00Z',$5,'ISOLATED_DELIVERED') RETURNING id`,
      [ordDelivered, cipher, nonce, authTag,rawTelegramId],
    )
  ).rows[0]!.id as string;
  await db.pool.query(
    `INSERT INTO supplier_purchases(order_id, supplier_product_id, partner_ref, state, quantity)
     VALUES($1, $2, $3, 'PURCHASED', 1)`,
    [ordDelivered, supplierProductExt, `pref-${randomUUID()}`],
  );
  await db.pool.query(
    `INSERT INTO delivery_attempts(fulfillment_id, channel, attempt_no, outcome, attempted_at,delivery_part,telegram_message_id)
     VALUES($1, 'TELEGRAM', 1, 'SENT', '2026-11-10T09:30:00Z',1,'12345')`,
    [fulfillDeliveredId],
  );
  await db.pool.query(`INSERT INTO fulfillment_delivery_parts(fulfillment_id,part_no,part_kind,state,message_id)
    VALUES($1,1,'CREDENTIAL_ZIP_DOCUMENT','SENT','12345')`, [fulfillDeliveredId]);

  //    b) DELIVERY_FAILED order (canRetryDelivery=true, canManualReview=true)
  const ordDelivFailed = await seedOrder({
    publicCode: 'SS-DF-1',
    price: 130000,
    paymentState: 'PAID',
    purchaseState: 'PURCHASED',
    fulfillmentState: 'DELIVERY_FAILED',
  });
  const fulfillFailedId = (
    await db.pool.query(
      `INSERT INTO fulfillments(order_id, ciphertext, nonce, auth_tag, key_version, state)
       VALUES($1, $2, $3, $4, 'v1', 'DELIVERY_FAILED') RETURNING id`,
      [ordDelivFailed, cipher, nonce, authTag],
    )
  ).rows[0]!.id as string;
  await db.pool.query(
    `INSERT INTO supplier_purchases(order_id, supplier_product_id, partner_ref, state, quantity)
     VALUES($1, $2, $3, 'PURCHASED', 1)`,
    [ordDelivFailed, supplierProductExt, `pref-${randomUUID()}`],
  );
  await db.pool.query(
    `INSERT INTO worker_jobs(kind, aggregate_id, state, attempts, last_error_code, payload)
     VALUES('DELIVERY', $1, 'FAILED', 1, 'BOT_BLOCKED', '{"phase":"P08_LIVE"}'::jsonb)`,
    [ordDelivFailed],
  );
  await db.pool.query(
    `INSERT INTO fulfillment_delivery_parts(fulfillment_id, part_no, part_kind, state)
     VALUES($1, 1, 'LEGACY', 'PENDING')`,
    [fulfillFailedId],
  );
  await db.pool.query(
    `INSERT INTO delivery_attempts(fulfillment_id, channel, attempt_no, outcome, error_code, attempted_at)
     VALUES($1, 'TELEGRAM', 1, 'FAILED', 'BOT_BLOCKED', now())`,
    [fulfillFailedId],
  );

  //    c) DELIVERY_UNCERTAIN order (canRetryDelivery=false, canManualReview=true)
  const ordDelivUncertain = await seedOrder({
    publicCode: 'SS-DU-1',
    price: 140000,
    paymentState: 'PAID',
    purchaseState: 'PURCHASED',
    fulfillmentState: 'DELIVERY_UNCERTAIN',
  });
  const fulfillUncertainId = (
    await db.pool.query(
      `INSERT INTO fulfillments(order_id, ciphertext, nonce, auth_tag, key_version, state)
       VALUES($1, $2, $3, $4, 'v1', 'DELIVERY_FAILED') RETURNING id`,
      [ordDelivUncertain, cipher, nonce, authTag],
    )
  ).rows[0]!.id as string;
  await db.pool.query(
    `INSERT INTO supplier_purchases(order_id, supplier_product_id, partner_ref, state, quantity)
     VALUES($1, $2, $3, 'PURCHASED', 1)`,
    [ordDelivUncertain, supplierProductExt, `pref-${randomUUID()}`],
  );
  await db.pool.query(
    `INSERT INTO worker_jobs(kind, aggregate_id, state, attempts, last_error_code)
     VALUES('DELIVERY', $1, 'FAILED', 1, 'TRANSPORT_UNKNOWN')`,
    [ordDelivUncertain],
  );
  await db.pool.query(
    `INSERT INTO delivery_attempts(fulfillment_id, channel, attempt_no, outcome, error_code, attempted_at)
     VALUES($1, 'TELEGRAM', 1, 'UNCERTAIN', 'TRANSPORT_UNKNOWN', now())`,
    [fulfillUncertainId],
  );

  //    d) RECONCILING order with open reconciliation case (canRetryDelivery=false, canManualReview=true)
  const ordReconciling = await seedOrder({
    publicCode: 'SS-REC-1',
    price: 160000,
    paymentState: 'PAID',
    purchaseState: 'RECONCILING',
    fulfillmentState: 'NOT_READY',
  });
  await db.pool.query(
    `INSERT INTO reconciliation_cases(order_id, reason_code, status) VALUES($1, 'PURCHASE_TRANSPORT_UNKNOWN', 'OPEN')`,
    [ordReconciling],
  );

  const ownerHeaders = { authorization: 'Bearer owner-token' };
  const adminHeaders = { authorization: 'Bearer admin-token' };

  try {
    await t.test('delivery evidence is scoped to its fulfillment and requires a matching sent attempt', async () => {
      async function assertDelivery(verified: boolean) {
        for (const route of ['orders', 'fulfillment']) {
          const response = await app.inject({
            url: `/admin/${route}/${ordDelivered}`,
            headers: ownerHeaders,
          });
          assert.equal(response.statusCode, 200, response.body);
          const data = response.json().data;
          assert.equal(data.deliveryChannel, 'TELEGRAM');
          assert.equal(data.deliveryEvidence, verified ? 'VERIFIED' : 'UNVERIFIED');
          assert.equal(data.deliveryState, verified ? 'DELIVERED' : 'UNKNOWN');
          assert.equal(
            route === 'orders' ? data.orderState : data.purchaseStatus,
            verified ? 'DELIVERED' : 'UNKNOWN',
          );
        }
      }

      // SS-DF-1 has a pending part without a matching sent attempt; it must not
      // invalidate the fully acknowledged delivery of SS-DELIV-1.
      await assertDelivery(true);
      await db.pool.query(
        "UPDATE fulfillment_delivery_parts SET message_id='99999' WHERE fulfillment_id=$1",
        [fulfillDeliveredId],
      );
      try {
        // A SENT part alone is insufficient when its message has no matching attempt.
        await assertDelivery(false);
      } finally {
        await db.pool.query(
          "UPDATE fulfillment_delivery_parts SET message_id='12345' WHERE fulfillment_id=$1",
          [fulfillDeliveredId],
        );
      }
      await assertDelivery(true);
    });

    // --- A. PAYMENTS SUMMARY & RECONCILIATION CONSISTENCY ---
    const sumRes = await app.inject({ url: '/admin/payments/summary', headers: ownerHeaders });
    assert.equal(sumRes.statusCode, 200);
    const summary = sumRes.json().data;
    assert.equal(summary.totalCount, 10);
    assert.equal(summary.pendingCount, 3);
    assert.equal(summary.pendingAmountVnd, 200000);
    assert.equal(summary.expiredCount, 1);
    assert.equal(summary.canceledCount, 1);
    assert.equal(summary.failedCount, 3);
    assert.equal(summary.paidCount, 1);
    assert.equal(summary.paidAmountVnd, 150000);
    assert.equal(summary.reviewCount, 2); // 1 PAYMENT_REVIEW + 1 unclosed FAILED

    const recRes = await app.inject({
      url: '/admin/payments/reconciliation?page=1&limit=20',
      headers: ownerHeaders,
    });
    assert.equal(recRes.statusCode, 200);
    const recBody = recRes.json().data;
    assert.equal(recBody.total, summary.reviewCount);
    assert.deepEqual(
      recBody.items.map((x: { publicCode: string }) => x.publicCode).sort(),
      ['SS-FAIL-OPEN', 'SS-REV-1'],
    );

    // Check Search by payosOrderCode + Detail DTO redaction + signatureVerified/idempotentProcessed
    const searchCodeRes = await app.inject({
      url: '/admin/payments?search=710006',
      headers: ownerHeaders,
    });
    assert.equal(searchCodeRes.statusCode, 200);
    assert.equal(searchCodeRes.json().data.total, 1);

    const payDetailOwnerRes = await app.inject({
      url: `/admin/payments/${payReviewIntentId}`,
      headers: ownerHeaders,
    });
    assert.equal(payDetailOwnerRes.statusCode, 200);
    const payOwnerJson = payDetailOwnerRes.body;
    assert.ok(!payOwnerJson.includes('SECRET_CALLBACK_TOKEN_DO_NOT_LEAK'));
    assert.ok(!payOwnerJson.includes('RAW_PROVIDER_TX_SECRET_999'));
    assert.ok(!payOwnerJson.includes(rawTelegramId));
    assert.ok(!/checksum/i.test(payOwnerJson));
    const payOwnerData = payDetailOwnerRes.json().data;
    assert.equal(payOwnerData.payosOrderCode, 710006);
    assert.equal(payOwnerData.payosPaymentLinkId, 'plink_real_review_710006');
    assert.match(payOwnerData.safeTransactionRef, /^[a-f0-9]{16}$/);
    assert.equal(payOwnerData.signatureVerified, true);
    assert.equal(payOwnerData.idempotentProcessed, true);
    await t.test('payment audit flags require actual inbox evidence for paid and unprocessed rows', async () => {
      const paid = await app.inject({ url: `/admin/payments/${deliveredIntentId}`, headers: ownerHeaders });
      assert.equal(paid.statusCode, 200);
      assert.equal(paid.json().data.status, 'PAID');
      assert.equal(paid.json().data.idempotentProcessed, null);
      assert.equal(paid.json().data.signatureVerified, null);
      await db.pool.query('UPDATE payment_event_inbox SET processed_at=NULL WHERE event_key=$1', [inboxEventKey]);
      const unprocessed = await app.inject({ url: `/admin/payments/${payReviewIntentId}`, headers: ownerHeaders });
      assert.equal(unprocessed.statusCode, 200);
      assert.equal(unprocessed.json().data.idempotentProcessed, false);
      await db.pool.query('UPDATE payment_event_inbox SET processed_at=now() WHERE event_key=$1', [inboxEventKey]);
    });

    await t.test('orders filter and detail preserve every payment state without legacy-state overlap', async () => {
      const scenarios = [
        [ordPending, 'PENDING_PAYMENT', 'PENDING'],
        [ordCreatePending, 'CREATE_PENDING', 'CREATE_PENDING'],
        [ordCreateUnknown, 'CREATE_UNKNOWN', 'CREATE_UNKNOWN'],
        [ordExpired, 'EXPIRED', 'EXPIRED'],
        [ordCanceled, 'CANCELED', 'CANCELED'],
        [ordFailedOpen, 'FAILED', 'FAILED'],
        [ordPayReview, 'PAYMENT_REVIEW', 'PAYMENT_REVIEW'],
      ] as const;
      for (const [orderId, filter, paymentStatus] of scenarios) {
        const response = await app.inject({ url: `/admin/orders?status=${filter}`, headers: ownerHeaders });
        assert.equal(response.statusCode, 200, response.body);
        const data = response.json().data;
        assert.ok(data.items.some((item: { id: string }) => item.id === orderId), filter);
        assert.ok(data.items.every((item: { paymentStatus: string }) => item.paymentStatus === paymentStatus), filter);
        const detail = await app.inject({ url: `/admin/orders/${orderId}`, headers: ownerHeaders });
        assert.equal(detail.statusCode, 200);
        assert.equal(detail.json().data.orderState, filter);
        const emptyPage = await app.inject({ url: `/admin/orders?status=${filter}&page=100000`, headers: ownerHeaders });
        assert.equal(emptyPage.statusCode, 200);
        assert.deepEqual(emptyPage.json().data.items, []);
        assert.equal(emptyPage.json().data.total, data.total);
      }
      const unknown = await app.inject({ url: '/admin/orders?status=UNKNOWN', headers: ownerHeaders });
      assert.equal(unknown.statusCode, 200);
      assert.equal(unknown.json().data.total, 0);
    });

    await t.test('orders search finds actual payOS code, link ID and displayed hashed reference on empty pages too', async () => {
      const order = await app.inject({ url: `/admin/orders/${ordPayReview}`, headers: ownerHeaders });
      for (const search of ['710006', 'plink_real_review_710006', order.json().data.safePaymentRef]) {
        const response = await app.inject({ url: `/admin/orders?search=${encodeURIComponent(search)}`, headers: ownerHeaders });
        assert.equal(response.statusCode, 200, response.body);
        assert.equal(response.json().data.total, 1);
        assert.equal(response.json().data.items[0].id, ordPayReview);
        assert.ok(!response.body.includes('RAW_PROVIDER_TX_SECRET_999'));
        const empty = await app.inject({ url: `/admin/orders?search=${encodeURIComponent(search)}&page=100000`, headers: ownerHeaders });
        assert.equal(empty.statusCode, 200);
        assert.equal(empty.json().data.total, 1);
        assert.deepEqual(empty.json().data.items, []);
      }
      const injection = await app.inject({ url: `/admin/orders?search=${encodeURIComponent("' OR 1=1 --")}`, headers: ownerHeaders });
      assert.equal(injection.statusCode, 200);
      assert.equal(injection.json().data.total, 0);
    });

    await t.test('resolution queue excludes delivered and refunded rows while terminal history remains filterable', async () => {
      const active = await app.inject({ url: '/admin/order-resolutions?limit=100', headers: ownerHeaders });
      assert.equal(active.statusCode, 200);
      const queue = active.json().data;
      assert.ok(queue.items.length > 0);
      assert.ok(queue.items.every((item: { needsAttention: boolean }) => item.needsAttention));
      assert.ok(!queue.items.some((item: { orderId: string }) => [ordDelivered, ordFailedRefunded].includes(item.orderId)));
      const empty = await app.inject({ url: '/admin/order-resolutions?page=100000', headers: ownerHeaders });
      assert.equal(empty.json().data.total, queue.total);
      assert.deepEqual(empty.json().data.items, []);
      for (const [status, orderId] of [['RESOLVED_DELIVERED', ordDelivered], ['REFUNDED', ordFailedRefunded]]) {
        const history = await app.inject({ url: `/admin/order-resolutions?status=${status}`, headers: ownerHeaders });
        assert.equal(history.statusCode, 200);
        assert.ok(history.json().data.items.some((item: { orderId: string }) => item.orderId === orderId));
      }
    });
    assert.equal(payOwnerData.reconciliationReason, 'AMOUNT_MISMATCH');
    assert.equal(payOwnerData.customerDisplay, 'Minh Anh');
    assert.equal(payOwnerData.customerIdMasked, '88******11');

    // Non-owner redacts customer info (pseudonymous label only, null masked ID, zero PII leak)
    const payDetailAdminRes = await app.inject({
      url: `/admin/payments/${payReviewIntentId}`,
      headers: adminHeaders,
    });
    assert.equal(payDetailAdminRes.statusCode, 200);
    assert.equal(payDetailAdminRes.json().data.customerDisplay, `Khách hàng #${customerId.slice(0, 8)}`);
    assert.equal(payDetailAdminRes.json().data.customerIdMasked, null);
    assert.ok(!payDetailAdminRes.body.includes(rawTelegramId));
    assert.ok(!payDetailAdminRes.body.includes('minhanh_qa'));
    assert.ok(!payDetailAdminRes.body.includes('Minh Anh'));

    // Out-of-bounds pagination preserves total and returns items: []
    const emptyPageRes = await app.inject({
      url: '/admin/payments?page=99&limit=25',
      headers: ownerHeaders,
    });
    assert.equal(emptyPageRes.statusCode, 200);
    assert.equal(emptyPageRes.json().data.total, 10);
    assert.deepEqual(emptyPageRes.json().data.items, []);

    // --- B. FULFILLMENT METRICS, RECONCILIATION, GUIDANCE & SERVER GUARDS ---
    const fulMetricsRes = await app.inject({
      url: '/admin/fulfillment/metrics',
      headers: ownerHeaders,
    });
    assert.equal(fulMetricsRes.statusCode, 200);
    const fulMetrics = fulMetricsRes.json().data;
    assert.equal(fulMetrics.reviewCount, 3); // SS-DF-1, SS-DU-1, SS-REC-1

    const fulRecRes = await app.inject({
      url: '/admin/fulfillment/reconciliation?page=1&limit=20',
      headers: ownerHeaders,
    });
    assert.equal(fulRecRes.statusCode, 200);
    assert.equal(fulRecRes.json().data.total, fulMetrics.reviewCount);
    assert.deepEqual(
      fulRecRes.json().data.items.map((x: { publicCode: string }) => x.publicCode).sort(),
      ['SS-DF-1', 'SS-DU-1', 'SS-REC-1'],
    );

    const fulRecSearchRes = await app.inject({
      url: '/admin/fulfillment/reconciliation?search=SS-DU-1',
      headers: ownerHeaders,
    });
    assert.equal(fulRecSearchRes.statusCode, 200);
    assert.equal(fulRecSearchRes.json().data.total, 1);

    const fulUncertainRes = await app.inject({
      url: `/admin/fulfillment/${ordDelivUncertain}`,
      headers: ownerHeaders,
    });
    assert.equal(fulUncertainRes.statusCode, 200);
    const fulUncertain = fulUncertainRes.json().data;
    assert.equal(fulUncertain.amountVnd, 140000);
    assert.equal(fulUncertain.safeReasonCode, 'TRANSPORT_UNKNOWN');
    assert.equal(fulUncertain.decisionGuidance, 'DELIVERY_UNCERTAIN_VERIFY_FIRST');
    assert.deepEqual(fulUncertain.allowedActions, {
      canRetryDelivery: false,
      canManualReview: true,
    });

    const fulDelivRes = await app.inject({
      url: `/admin/fulfillment/${ordDelivered}`,
      headers: ownerHeaders,
    });
    assert.equal(fulDelivRes.statusCode, 200);
    assert.equal(fulDelivRes.json().data.deliveredAt, '2026-11-10T09:30:00.000Z');
    assert.deepEqual(fulDelivRes.json().data.allowedActions, {
      canRetryDelivery: false,
      canManualReview: false,
    });

    // Server permission enforcement: non-owner -> 403, unsafe retry -> 409
    const forbidRetry = await app.inject({
      method: 'POST',
      url: `/admin/fulfillment/${ordDelivFailed}/retry-delivery`,
      headers: adminHeaders,
    });
    assert.equal(forbidRetry.statusCode, 403);

    const forbidManual = await app.inject({
      method: 'POST',
      url: `/admin/fulfillment/${ordDelivUncertain}/manual-review`,
      headers: adminHeaders,
    });
    assert.equal(forbidManual.statusCode, 403);

    const unsafeRetry = await app.inject({
      method: 'POST',
      url: `/admin/fulfillment/${ordDelivUncertain}/retry-delivery`,
      headers: ownerHeaders,
    });
    assert.equal(unsafeRetry.statusCode, 409);

    // --- C. CROSS-ROUTE ORDERS CONSISTENCY & UUID SEARCH & PERMISSION PARITY ---
    const orderUuidSearch = await app.inject({
      url: `/admin/orders?search=${ordDelivFailed}`,
      headers: ownerHeaders,
    });
    assert.equal(orderUuidSearch.statusCode, 200);
    assert.equal(orderUuidSearch.json().data.total, 1);
    assert.equal(orderUuidSearch.json().data.items[0].id, ordDelivFailed);

    const orderGlobalAttention = await app.inject({
      url: '/admin/orders?status=ATTENTION&limit=1',
      headers: ownerHeaders,
    });
    assert.equal(orderGlobalAttention.statusCode, 200);
    assert.equal(orderGlobalAttention.json().data.total, 5); // SS-REV-1, SS-FAIL-REFUND (PURCHASE_FAILED), SS-DF-1, SS-DU-1, SS-REC-1

    const ordDelivOwnerRes = await app.inject({
      url: `/admin/orders/${ordDelivered}`,
      headers: ownerHeaders,
    });
    assert.equal(ordDelivOwnerRes.statusCode, 200);
    const ordDelivOwner = ordDelivOwnerRes.json().data;
    assert.equal(ordDelivOwner.storeProductId, productId);
    assert.equal(ordDelivOwner.payosOrderCode, 710010);
    assert.match(ordDelivOwner.safePaymentRef, /^[a-f0-9]{16}$/);
    assert.equal(ordDelivOwner.deliveredAt, '2026-11-10T09:30:00.000Z');
    assert.equal(ordDelivOwner.customerDisplay, 'Minh Anh');
    assert.equal(ordDelivOwner.customerIdMasked, '88******11');

    // Cross-endpoint allowedActions parity: /orders/:id, /fulfillment/:id, /order-resolutions/:id agree 100%
    const [ordDfRes, fulDfRes, resDfRes] = await Promise.all([
      app.inject({ url: `/admin/orders/${ordDelivFailed}`, headers: ownerHeaders }),
      app.inject({ url: `/admin/fulfillment/${ordDelivFailed}`, headers: ownerHeaders }),
      app.inject({ url: `/admin/order-resolutions/${ordDelivFailed}`, headers: ownerHeaders }),
    ]);
    assert.equal(ordDfRes.statusCode, 200);
    assert.equal(fulDfRes.statusCode, 200);
    assert.equal(resDfRes.statusCode, 200);
    assert.equal(ordDfRes.json().data.paymentIntentId, null);
    assert.equal(ordDfRes.json().data.paymentId, null);
    assert.equal(ordDfRes.json().data.payosOrderCode, null);
    assert.deepEqual(ordDfRes.json().data.allowedActions, {
      canRetryDelivery: true,
      canManualReview: true,
    });
    assert.deepEqual(fulDfRes.json().data.allowedActions, {
      canRetryDelivery: true,
      canManualReview: true,
    });
    assert.deepEqual(resDfRes.json().data.allowedActions, {
      canRetryDelivery: true,
      canManualReview: true,
    });

    // Admin redaction on Orders & Fulfillment (never exposes raw ID or Telegram profile)
    const [ordDelivAdminRes, fulDelivAdminRes] = await Promise.all([
      app.inject({ url: `/admin/orders/${ordDelivered}`, headers: adminHeaders }),
      app.inject({ url: `/admin/fulfillment/${ordDelivered}`, headers: adminHeaders }),
    ]);
    const expectedAnonLabel = `Khách hàng #${customerId.slice(0, 8)}`;
    assert.equal(ordDelivAdminRes.json().data.customerDisplay, expectedAnonLabel);
    assert.equal(ordDelivAdminRes.json().data.customerIdMasked, null);
    assert.equal(fulDelivAdminRes.json().data.customerDisplay, expectedAnonLabel);
    assert.equal(fulDelivAdminRes.json().data.customerIdMasked, null);
    assert.ok(!ordDelivAdminRes.body.includes(rawTelegramId));
    assert.ok(!ordDelivAdminRes.body.includes('minhanh_qa'));
    assert.ok(!ordDelivAdminRes.body.includes('Minh Anh'));
    assert.ok(!fulDelivAdminRes.body.includes(rawTelegramId));
    assert.ok(!fulDelivAdminRes.body.includes('minhanh_qa'));
    assert.ok(!fulDelivAdminRes.body.includes('Minh Anh'));

    // Verify bounded SQL query counts on hot paths (no N+1 storms)
    const routeMetrics = records.filter(
      (r) => r.msg === 'request completed' && r.statusCode === 200 && typeof r.dbQueryCount === 'number',
    );
    assert.ok(routeMetrics.length > 0);
    for (const metric of routeMetrics) {
      assert.ok(
        Number(metric.dbQueryCount) <= 5,
        `Expected <= 5 SQL queries for ${String(metric.route)}, got ${String(metric.dbQueryCount)}`,
      );
      t.diagnostic(
        `${String(metric.method)} ${String(metric.route)} -> dbQueryCount=${String(metric.dbQueryCount)}, dbQueryTotalMs=${String(metric.dbQueryTotalMs)}, durationMs=${String(metric.durationMs)}`,
      );
    }
  } finally {
    await app.close();
  }
});
