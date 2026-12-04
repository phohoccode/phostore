import type { PurchaseInputs, PaymentView } from '@sumistore/contracts';
import { CustomerRepository } from '@sumistore/customer';
import { encryptUtf8 } from '@sumistore/security';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { createReserved } from './payment-provider.js';
import type { PaymentRepository } from './payment-repository.js';
import { PaymentError, select, websiteCheckoutOwner } from './payment-shared.js';
import { checkoutResult } from './payment-state-machine.js';
import { status } from './payment-status.js';
import {
  checkoutInputFingerprint,
  parsePurchaseInputs,
  purchaseInputsSchema,
} from './purchase-inputs.js';
import { reserveDiscount } from './discounts.js';
import { debitWalletForOrder } from './wallet.js';
import {
  assertMatchingCheckoutRow,
  buildCheckoutIdempotencyContext,
  findReusableCheckoutInTx,
} from './checkout-idempotency.js';
import {
  applyCheckoutDiscountInTx,
  fingerprintSnapshot,
  prepareCheckoutDiscountCode,
  runCheckoutPreflights,
  validateCheckoutInputs,
} from './checkout-discount.js';

export { fingerprintSnapshot, validateCheckoutInputs } from './checkout-discount.js';

/** Reserves checkout orders, stock, discount coupons, and idempotency keys atomically. */
export async function checkout(
  repo: PaymentRepository,
  productToken: string,
  user: string,
  checkoutKey = 'default',
  quantity = 1,
  expected?: { token: string; revision: number; chat: string },
  customerId?: string,
  quoted?: {
    unitPriceVnd: number;
    version: number;
    expiresAt: number;
    inputFingerprint?: string;
    sourceFingerprint?: string;
    discount?: { discountVnd: number; revision: number } | null;
  },
  rawPurchaseInputs?: PurchaseInputs,
  discountCode?: string,
  paymentMethod: 'PAYOS_QR' | 'WALLET' = 'PAYOS_QR',
  admitNewAttempt?: () => Promise<void>,
): Promise<PaymentView> {
  repo.allow(user);
  if (
    paymentMethod === 'WALLET' &&
    (!repo.ownsWalletPayments() || repo.options.walletCheckoutEnabled !== true || !customerId)
  )
    throw new PaymentError('WALLET_DISABLED', 503);
  const normalizedDiscountCode = await prepareCheckoutDiscountCode(repo, discountCode, customerId);
  const parsedInputs = purchaseInputsSchema.optional().safeParse(rawPurchaseInputs);
  if (!parsedInputs.success) throw new PaymentError('INVALID_PURCHASE_INPUT', 400);
  const canonicalInputs = parsePurchaseInputs(parsedInputs.data);
  const inputFingerprint = checkoutInputFingerprint(
    canonicalInputs,
    repo.options.customer.callbackSecret,
  );
  const originalReference = productToken;
  const originalUser = user;
  const resolvedId = await new CustomerRepository(
    repo.pool,
    repo.options.customer,
  ).checkoutProductId(productToken);
  if (!resolvedId) throw new PaymentError('PRODUCT_UNAVAILABLE');
  productToken = resolvedId;
  if (repo.channel() === 'WEBSITE' && customerId) {
    customerId = customerId.toLowerCase();
    user = websiteCheckoutOwner(customerId);
  }
  repo.emitPayos('payment.checkout.started', { operation: 'checkout', outcome: 'STARTED' });
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(checkoutKey)) throw new PaymentError('INVALID_CHECKOUT_KEY');
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100)
    throw new PaymentError('INVALID_QUANTITY');

  const idempotencyCtx = buildCheckoutIdempotencyContext({
    repo,
    user,
    originalUser,
    productToken,
    originalReference,
    checkoutKey,
    customerId,
    paymentMethod,
    discountCode: normalizedDiscountCode,
    canonicalInputs,
    inputFingerprint,
  });

  const prior = (await repo.pool.query(idempotencyCtx.requestSelect, idempotencyCtx.requestValues))
    .rows[0];
  if (prior) {
    assertMatchingCheckoutRow(
      prior,
      paymentMethod,
      quantity,
      productToken,
      idempotencyCtx.sameInput,
    );
    const result = await status(
      repo,
      String(prior.callback_token),
      String(prior.owner_telegram_snapshot),
    );
    return checkoutResult(repo, result, false);
  }
  if (repo.options.purchaseRuntimeEnabled === false)
    throw new PaymentError('PURCHASE_RUNTIME_DISABLED', 503);

  const availability = await runCheckoutPreflights(repo, productToken, quantity);

  const reservation = await repo.tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `checkout:${repo.mode()}:${repo.channel()}:${user}`,
    ]);
    const reusable = await findReusableCheckoutInTx({
      c,
      repo,
      ctx: idempotencyCtx,
      user,
      productToken,
      customerId,
      quantity,
      paymentMethod,
    });
    if (reusable) return { r: reusable, create: false };

    const draft = expected
      ? (
          await c.query(
            `SELECT * FROM bot_quantity_drafts WHERE token=$1 AND owner_telegram_id=$2 AND chat_id=$3
         AND revision=$4 AND stage='CONFIRM' AND expires_at>now() FOR UPDATE`,
            [expected.token, user, expected.chat, expected.revision],
          )
        ).rows[0]
      : null;
    if (
      expected &&
      (!draft || draft.quantity !== quantity || draft.product_token !== originalReference)
    )
      throw new PaymentError('DRAFT_EXPIRED');
    if (repo.mode() === 'LIVE') {
      const setting = (await c.query("SELECT value FROM settings WHERE key='sales_maintenance'"))
        .rows[0];
      if (setting?.value?.enabled ?? repo.options.salesMaintenance ?? false)
        throw new PaymentError('SALES_MAINTENANCE', 503);
    }
    // Preserve replays and active QR reuse after the customer's new-attempt quota is exhausted.
    if (admitNewAttempt) await admitNewAttempt();
    const snapshot = await new CustomerRepository(c, repo.options.customer).checkoutSnapshot(
      productToken,
    );
    if (!snapshot) throw new PaymentError('PRODUCT_UNAVAILABLE');
    const validatedInputs = validateCheckoutInputs(repo, snapshot, quantity, canonicalInputs);
    const sourceFingerprint = fingerprintSnapshot(repo, snapshot);
    if (
      (snapshot.supplierId === 'canboso' ||
        snapshot.supplierId === 'nghienai' ||
        snapshot.supplierId === 'lehai') &&
      (!quoted ||
        quoted.inputFingerprint !== inputFingerprint ||
        quoted.sourceFingerprint !== sourceFingerprint)
    )
      throw new PaymentError('INVALID_QUOTE', 400);
    if (
      quoted &&
      (quoted.expiresAt <= repo.now().getTime() ||
        quoted.unitPriceVnd !== snapshot.unitPriceVnd ||
        quoted.version !== snapshot.version)
    )
      throw new PaymentError('QUOTE_CHANGED', 409);
    if (
      availability &&
      (Date.now() - Date.parse(availability.checkedAt) > 45_000 ||
        availability.unitCostVnd !== snapshot.costVnd ||
        quantity > (availability.stockQty ?? 0))
    )
      throw new PaymentError('SUPPLIER_STOCK_UNVERIFIED');
    if (
      draft &&
      (Number(draft.unit_price_vnd) !== snapshot.unitPriceVnd ||
        draft.stock_snapshot !== snapshot.stockQty ||
        draft.version_snapshot !== snapshot.version)
    )
      throw new PaymentError('QUOTE_CHANGED');
    if (quantity > (repo.options.customer.quantityMax ?? 100) || quantity > snapshot.stockQty)
      throw new PaymentError('QUANTITY_UNAVAILABLE');
    if (
      repo.mode() === 'LIVE' &&
      quantity >
        (await availableStock(
          repo,
          c,
          snapshot.supplierProductId,
          availability?.stockQty ?? snapshot.stockQty,
          null,
          snapshot.supplierOfferId,
        ))
    )
      throw new PaymentError('QUANTITY_UNAVAILABLE');
    const subtotal = BigInt(snapshot.unitPriceVnd) * BigInt(quantity);
    if (subtotal > BigInt(Number.MAX_SAFE_INTEGER)) throw new PaymentError('AMOUNT_OUT_OF_RANGE');
    const cid = customerId
      ? (await c.query('SELECT id FROM customers WHERE id=$1::uuid FOR UPDATE', [customerId]))
          .rows[0]?.id
      : ((
          await c.query(
            'INSERT INTO customers(telegram_user_id) VALUES($1) ON CONFLICT DO NOTHING RETURNING id',
            [user],
          )
        ).rows[0]?.id ??
        (await c.query('SELECT id FROM customers WHERE telegram_user_id=$1', [user])).rows[0]?.id);
    if (!cid) throw new PaymentError('CUSTOMER_NOT_FOUND', 404);
    const discount = await applyCheckoutDiscountInTx({
      c,
      repo,
      discountCode: normalizedDiscountCode,
      quotedDiscount: quoted?.discount,
      customerId: String(cid),
      snapshot,
      quantity,
      subtotal,
    });
    const total = BigInt(discount?.totalVnd ?? Number(subtotal));
    const oid = randomUUID();
    const publicCode = `SS${randomBytes(8).toString('hex').toUpperCase()}`;
    const expires = new Date(repo.now().getTime() + (repo.options.ttlSeconds ?? 900) * 1000);
    await c.query(
      `INSERT INTO orders(id,public_code,customer_id,store_product_id,quantity,sale_price_snapshot_vnd,cost_price_snapshot_vnd,product_title_snapshot,product_version_snapshot,effective_sellable_snapshot,owner_telegram_snapshot,total_snapshot_vnd,payment_expires_at,payment_mode,sales_channel,payment_provider,payment_currency,payment_method,supplier_product_snapshot,supplier_id,supplier_offer_id,supplier_purchase_snapshot,discount_snapshot)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,true,$10,$11,$12,$13,$14,$15,'VND',$16,$17,$18,$19,$20,$21)`,
      [
        oid,
        publicCode,
        cid,
        snapshot.shopId,
        quantity,
        snapshot.unitPriceVnd,
        snapshot.costVnd,
        snapshot.title,
        snapshot.version,
        user,
        Number(total),
        expires,
        repo.mode(),
        repo.channel(),
        paymentMethod === 'WALLET' ? 'WALLET' : 'PAYOS',
        paymentMethod,
        snapshot.supplierProductId,
        snapshot.supplierId || 'sumistore',
        snapshot.supplierOfferId || null,
        JSON.stringify(
          snapshot.supplierId === 'canboso' ||
            snapshot.supplierId === 'nghienai' ||
            snapshot.supplierId === 'lehai'
            ? {
                version: 2,
                productType: snapshot.productType,
                purchaseRequirements: snapshot.purchaseRequirements || {},
                currency: 'VND',
                amount: String(snapshot.costVnd),
                approved: true,
                inputFingerprint,
                inputs: encryptUtf8(
                  JSON.stringify(validatedInputs || {}),
                  repo.options.purchaseInputKeys!.keyring[
                    repo.options.purchaseInputKeys!.currentKeyVersion
                  ]!,
                  repo.options.purchaseInputKeys!.currentKeyVersion,
                  `checkout-inputs:${oid}:${user}`,
                ),
              }
            : {},
        ),
        discount ? JSON.stringify(discount) : null,
      ],
    );
    if (discount) await reserveDiscount(c, discount, oid, String(cid));
    const merchantFingerprint = paymentMethod === 'PAYOS_QR' ? repo.merchantFingerprint() : null;
    const orderCode =
      paymentMethod === 'PAYOS_QR'
        ? (
            await c.query('SELECT reserve_payos_order_code($1,$2) AS n', [
              merchantFingerprint,
              repo.mode(),
            ])
          ).rows[0]!.n
        : null;
    const pid = (
      await c.query(
        "INSERT INTO payments(order_id,provider,payos_order_code,amount_vnd,currency,status) VALUES($1,$2,$3,$4,'VND',$5) RETURNING id",
        [
          oid,
          paymentMethod === 'WALLET' ? 'WALLET' : 'PAYOS',
          orderCode,
          Number(total),
          paymentMethod === 'WALLET' ? 'PAID' : 'PENDING',
        ],
      )
    ).rows[0]!.id;
    const intent = (
      await c.query(
        "INSERT INTO payment_intents(order_id,payment_id,idempotency_key,callback_token,product_token,status,mode,sales_channel,payment_provider,currency,order_code,merchant_fingerprint,create_outcome,reconcile_lease_until) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'VND',$10,$11,$12,$13) RETURNING id",
        [
          oid,
          pid,
          idempotencyCtx.idempotencyKey,
          randomBytes(18).toString('base64url'),
          productToken,
          paymentMethod === 'WALLET' ? 'PAID' : 'CREATE_PENDING',
          repo.mode(),
          repo.channel(),
          paymentMethod === 'WALLET' ? 'WALLET' : 'PAYOS',
          orderCode,
          merchantFingerprint,
          paymentMethod === 'WALLET' ? 'WALLET_PAID' : 'RESERVED',
          paymentMethod === 'WALLET' ? null : new Date(repo.now().getTime() + 60_000),
        ],
      )
    ).rows[0]!;
    await repo.audit(
      c,
      intent.id,
      `create:${intent.id}`,
      paymentMethod === 'WALLET' ? 'WALLET_PAYMENT_COMPLETED' : 'CREATE_RESERVED',
      null,
      paymentMethod === 'WALLET' ? 'PAID' : 'CREATE_PENDING',
    );
    if (paymentMethod === 'WALLET') {
      await debitWalletForOrder(c, String(cid), oid, Number(total));
      await c.query("UPDATE orders SET payment_state='PAID' WHERE id=$1", [oid]);
      await c.query(
        'INSERT INTO worker_jobs(kind,aggregate_id,dedupe_key,payload) VALUES(\'PURCHASE\',$1,$2,\'{"source":"wallet"}\') ON CONFLICT DO NOTHING',
        [oid, `purchase:${oid}`],
      );
    }
    await c.query('INSERT INTO checkout_request_keys(request_hash,order_id) VALUES($1,$2)', [
      idempotencyCtx.requestHash,
      oid,
    ]);
    if (repo.mode() === 'LIVE')
      await c.query(
        snapshot.supplierOfferId
          ? 'INSERT INTO checkout_stock_reservations(order_id,supplier_offer_id,quantity) VALUES($1,$2,$3)'
          : `INSERT INTO checkout_stock_reservations(order_id,supplier_product_id,quantity)
               SELECT $1,id,$3 FROM supplier_products WHERE supplier_product_id=$2`,
        [oid, snapshot.supplierOfferId || snapshot.supplierProductId, quantity],
      );
    return { r: (await c.query(`${select} WHERE i.id=$1`, [intent.id])).rows[0]!, create: true };
  }).catch((error: unknown) => {
    if (error instanceof PaymentError && error.code === 'INSUFFICIENT_BALANCE')
      repo.log('warn', { event: 'wallet_insufficient_balance' }, 'wallet balance insufficient');
    throw error;
  });
  if (reservation.create && paymentMethod === 'WALLET') {
    repo.log('info', { event: 'wallet_payment_success' }, 'wallet payment committed');
    return checkoutResult(
      repo,
      await status(repo, String(reservation.r.callback_token), user),
      true,
    );
  }
  if (reservation.create) return createReserved(repo, reservation.r, user);
  return checkoutResult(
    repo,
    await status(
      repo,
      String(reservation.r.callback_token),
      String(reservation.r.owner_telegram_snapshot),
    ),
    false,
  );
}

export async function availableStock(
  repo: PaymentRepository,
  c: Pick<Pool, 'query'>,
  supplierProductId: string,
  remoteStock: number,
  ownOrderId: string | null = null,
  supplierOfferId?: string,
) {
  if (supplierOfferId) {
    const row = (
      await c.query(
        `SELECT GREATEST(0,$2::integer-COALESCE(sum(r.quantity)
        FILTER(WHERE r.state='HELD' OR (r.state='CONSUMED' AND r.consumed_at>=o.last_synced_at)),0))::integer AS available
        FROM supplier_offers o LEFT JOIN checkout_stock_reservations r ON r.supplier_offer_id=o.id AND r.order_id IS DISTINCT FROM $3::uuid
        WHERE o.id=$1 GROUP BY o.id`,
        [supplierOfferId, remoteStock, ownOrderId],
      )
    ).rows[0];
    return Number(row?.available || 0);
  }
  const row = (
    await c.query(
      `SELECT GREATEST(0,LEAST(p.stock_qty,$2::integer)-COALESCE(sum(r.quantity)
      FILTER(WHERE r.state='HELD' OR (r.state='CONSUMED' AND r.consumed_at>=p.synced_at)),0))::integer AS available
      FROM supplier_products p LEFT JOIN checkout_stock_reservations r ON r.supplier_product_id=p.id AND r.order_id IS DISTINCT FROM $3::uuid
      WHERE p.supplier_product_id=$1 GROUP BY p.id`,
      [supplierProductId, remoteStock, ownOrderId],
    )
  ).rows[0];
  return Number(row?.available ?? 0);
}

export async function availableStockBatch(
  c: Pick<Pool, 'query'>,
  inputs: readonly {
    key: string;
    supplierProductId: string;
    remoteStock: number;
    ownOrderId: string | null;
    supplierOfferId?: string;
  }[],
) {
  const result = new Map<string, number>();
  const offers = inputs.filter((input) => input.supplierOfferId);
  const products = inputs.filter((input) => !input.supplierOfferId);
  if (offers.length) {
    const rows = await c.query(
      `WITH input AS (
         SELECT * FROM jsonb_to_recordset($1::jsonb)
           AS x(key text,offer_id uuid,remote_stock integer,own_order_id uuid)
       )
       SELECT i.key,
         GREATEST(0,i.remote_stock-COALESCE(sum(r.quantity)
           FILTER(WHERE r.state='HELD' OR (r.state='CONSUMED' AND r.consumed_at>=o.last_synced_at)),0))::integer AS available
       FROM input i JOIN supplier_offers o ON o.id=i.offer_id
       LEFT JOIN checkout_stock_reservations r
         ON r.supplier_offer_id=o.id AND r.order_id IS DISTINCT FROM i.own_order_id
       GROUP BY i.key,i.remote_stock,o.last_synced_at`,
      [
        JSON.stringify(
          offers.map((input) => ({
            key: input.key,
            offer_id: input.supplierOfferId,
            remote_stock: input.remoteStock,
            own_order_id: input.ownOrderId,
          })),
        ),
      ],
    );
    for (const row of rows.rows) result.set(String(row.key), Number(row.available ?? 0));
  }
  if (products.length) {
    const rows = await c.query(
      `WITH input AS (
         SELECT * FROM jsonb_to_recordset($1::jsonb)
           AS x(key text,supplier_product_id text,remote_stock integer,own_order_id uuid)
       )
       SELECT i.key,
         GREATEST(0,LEAST(p.stock_qty,i.remote_stock)-COALESCE(sum(r.quantity)
           FILTER(WHERE r.state='HELD' OR (r.state='CONSUMED' AND r.consumed_at>=p.synced_at)),0))::integer AS available
       FROM input i JOIN supplier_products p ON p.supplier_product_id=i.supplier_product_id
       LEFT JOIN checkout_stock_reservations r
         ON r.supplier_product_id=p.id AND r.order_id IS DISTINCT FROM i.own_order_id
       GROUP BY i.key,p.stock_qty,i.remote_stock,p.synced_at`,
      [
        JSON.stringify(
          products.map((input) => ({
            key: input.key,
            supplier_product_id: input.supplierProductId,
            remote_stock: input.remoteStock,
            own_order_id: input.ownOrderId,
          })),
        ),
      ],
    );
    for (const row of rows.rows) result.set(String(row.key), Number(row.available ?? 0));
  }
  return result;
}
