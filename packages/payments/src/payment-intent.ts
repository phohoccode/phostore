import type { PaymentView } from '@sumistore/contracts';
import { validatePurchaseInputs, type PurchaseInputs } from '@sumistore/contracts';
import { CustomerRepository } from '@sumistore/customer';
import { encryptUtf8 } from '@sumistore/security';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { createReserved } from './payment-provider.js';
import type { PaymentRepository } from './payment-repository.js';
import { PaymentError, Row, hash, select, websiteCheckoutOwner } from './payment-shared.js';
import { checkoutResult } from './payment-state-machine.js';
import { status } from './payment-status.js';
import {
  checkoutInputFingerprint,
  parsePurchaseInputs,
  purchaseInputsSchema,
} from './purchase-inputs.js';
import {
  checkDiscount,
  reserveDiscount,
  normalizeDiscountCode,
  rateLimitDiscount,
  type DiscountSnapshot,
} from './discounts.js';
import type { SupplierFundingLine } from './supplier-funding.js';
import { debitWalletForOrder } from './wallet.js';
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
  if (discountCode !== undefined) {
    if (repo.channel() !== 'WEBSITE' || !customerId)
      throw new PaymentError('DISCOUNT_NOT_APPLICABLE');
    await rateLimitDiscount(repo.pool, customerId, repo.now());
    discountCode = normalizeDiscountCode(discountCode);
  }
  const parsedInputs = purchaseInputsSchema.optional().safeParse(rawPurchaseInputs);
  if (!parsedInputs.success) throw new PaymentError('INVALID_PURCHASE_INPUT', 400);
  const canonicalInputs = parsePurchaseInputs(parsedInputs.data);
  const inputFingerprint = checkoutInputFingerprint(
    canonicalInputs,
    repo.options.customer.callbackSecret,
  );
  const sameInput = (row: Row) =>
    (row.payment_method ?? 'PAYOS_QR') === paymentMethod &&
    (row.discount_snapshot?.code ?? null) === (discountCode ?? null) &&
    (row.supplier_purchase_snapshot?.version === 2
      ? row.supplier_purchase_snapshot.inputFingerprint === inputFingerprint
      : !canonicalInputs || Object.keys(canonicalInputs).length === 0);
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
  const idempotency = hash(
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
  const requestHashes = [requestHash, ...(['PAYOS_QR', 'WALLET'] as const).map((method) =>
    hash(`checkout-request:v2:${method}:${repo.mode()}:${repo.channel()}:${user}:${checkoutKey}`),
  )];
  const requestValues = [requestHashes, legacyKeys, user, customerId ?? null];
  const prior = (await repo.pool.query(requestSelect, requestValues)).rows[0];
  if (prior) {
    if (
      String(prior.payment_method ?? 'PAYOS_QR') !== paymentMethod ||
      prior.quantity !== quantity ||
      String(prior.store_product_id) !== productToken ||
      !sameInput(prior)
    )
      throw new PaymentError('CHECKOUT_CONFLICT', 409);
    const result = await status(
      repo,
      String(prior.callback_token),
      String(prior.owner_telegram_snapshot),
    );
    return checkoutResult(repo, result, false);
  }
  if (repo.options.purchaseRuntimeEnabled === false)
    throw new PaymentError('PURCHASE_RUNTIME_DISABLED', 503);
  const source = (
    await repo.pool.query('SELECT supplier_offer_id FROM store_products WHERE id=$1', [
      productToken,
    ])
  ).rows[0];
  const availability = source?.supplier_offer_id
    ? undefined
    : await repo.options.supplierPreflight?.(productToken, quantity);
  if (availability && availability.status !== 'AVAILABLE') {
    const code =
      availability.status === 'OUT_OF_STOCK'
        ? 'SUPPLIER_OUT_OF_STOCK'
        : availability.status === 'INSUFFICIENT_QTY'
          ? 'SUPPLIER_INSUFFICIENT_QTY'
          : availability.status === 'SUPPLIER_PRICE_CHANGED'
            ? 'SUPPLIER_PRICE_CHANGED'
            : 'SUPPLIER_STOCK_UNVERIFIED';
    throw new PaymentError(code);
  }
  if (repo.options.supplierFundingPreflight) {
    const fundingSnapshot = await new CustomerRepository(
      repo.pool,
      repo.options.customer,
    ).checkoutSnapshot(productToken, false);
    if (!fundingSnapshot) throw new PaymentError('PRODUCT_UNAVAILABLE');
    await repo.options.supplierFundingPreflight(
      [
        {
          supplierId: fundingSnapshot.supplierId || 'sumistore',
          quantity,
          costVnd: fundingSnapshot.costVnd,
        } satisfies SupplierFundingLine,
      ],
      repo.requestId(),
    );
  }
  const reservation = await repo.tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `checkout:${repo.mode()}:${repo.channel()}:${user}`,
    ]);
    const existing = (await c.query(requestSelect, requestValues)).rows[0];
    if (existing) {
      if (
        String(existing.payment_method ?? 'PAYOS_QR') !== paymentMethod ||
        existing.quantity !== quantity ||
        String(existing.store_product_id) !== productToken ||
        !sameInput(existing)
      )
        throw new PaymentError('CHECKOUT_CONFLICT', 409);
      return { r: existing, create: false };
    }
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
          !sameInput(unresolved)
        )
          throw new PaymentError('PAYMENT_RECONCILIATION_REQUIRED', 409);
        await c.query(
          'INSERT INTO checkout_request_keys(request_hash,order_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
          [requestHash, unresolved.order_id],
        );
        return { r: unresolved, create: false };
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
        if (!sameInput(active)) throw new PaymentError('CHECKOUT_CONFLICT', 409);
        await c.query(
          'INSERT INTO checkout_request_keys(request_hash,order_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
          [requestHash, active.order_id],
        );
        return { r: active, create: false };
      }

      // A cancellation request is a different safety fence: the original
      // payment may still settle, so a replacement order would create a
      // second charge against an order that is actively being canceled.
      const canceling = (
        await c.query(
          `${select} WHERE o.owner_telegram_snapshot=$1 AND i.product_token=$2 AND i.mode=$3 AND i.sales_channel=$4 AND i.superseded_by IS NULL
             AND i.status='PENDING' AND i.cancellation_state<>'NONE'
             ORDER BY i.created_at DESC LIMIT 1`,
          [user, productToken, repo.mode(), repo.channel()],
        )
      ).rows[0];
      if (canceling) throw new PaymentError('PAYMENT_RECONCILIATION_REQUIRED', 409);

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
      (snapshot.supplierId === 'canboso' || snapshot.supplierId === 'nghienai') &&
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
    let discount: DiscountSnapshot | null = null;
    if (discountCode) {
      if (!quoted?.discount) throw new PaymentError('INVALID_QUOTE', 400);
      const cost = BigInt(snapshot.costVnd) * BigInt(quantity);
      if (cost > BigInt(Number.MAX_SAFE_INTEGER)) throw new PaymentError('AMOUNT_OUT_OF_RANGE');
      discount = await checkDiscount(c, {
        code: normalizeDiscountCode(discountCode),
        customerId: String(cid),
        productId: snapshot.shopId,
        subtotal: Number(subtotal),
        cost: Number(cost),
        minMarginBps: repo.options.customer.minMarginBps ?? 1000,
        now: repo.now(),
        reserve: true,
      });
      if (
        quoted?.discount &&
        (quoted.discount.discountVnd !== discount.discountVnd ||
          quoted.discount.revision !== discount.revision)
      )
        throw new PaymentError('QUOTE_CHANGED', 409);
    }
    const total = BigInt(discount?.totalVnd ?? Number(subtotal));
    const oid = randomUUID(),
      publicCode = `SS${randomBytes(8).toString('hex').toUpperCase()}`,
      expires = new Date(repo.now().getTime() + (repo.options.ttlSeconds ?? 900) * 1000);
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
          snapshot.supplierId === 'canboso' || snapshot.supplierId === 'nghienai'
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
          idempotency,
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
      requestHash,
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
      [JSON.stringify(offers.map((input) => ({
        key: input.key,
        offer_id: input.supplierOfferId,
        remote_stock: input.remoteStock,
        own_order_id: input.ownOrderId,
      })))],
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
      [JSON.stringify(products.map((input) => ({
        key: input.key,
        supplier_product_id: input.supplierProductId,
        remote_stock: input.remoteStock,
        own_order_id: input.ownOrderId,
      })))],
    );
    for (const row of rows.rows) result.set(String(row.key), Number(row.available ?? 0));
  }
  return result;
}

export function fingerprintSnapshot(
  repo: PaymentRepository,
  snapshot: NonNullable<Awaited<ReturnType<CustomerRepository['checkoutSnapshot']>>>,
) {
  return createHmac('sha256', repo.options.customer.callbackSecret)
    .update(
      JSON.stringify({
        supplier: snapshot.supplierId || 'sumistore',
        offer: snapshot.supplierOfferId || null,
        product: snapshot.supplierProductId,
        productType: snapshot.productType || 'account',
        requirements: snapshot.purchaseRequirements || {},
        costVnd: snapshot.costVnd,
      }),
    )
    .digest('hex');
}

export function validateCheckoutInputs(
  repo: PaymentRepository,
  snapshot: NonNullable<Awaited<ReturnType<CustomerRepository['checkoutSnapshot']>>>,
  quantity: number,
  inputs: PurchaseInputs | undefined,
) {
  const result = validatePurchaseInputs(
    {
      supplierId: snapshot.supplierId || 'sumistore',
      externalProductId: snapshot.supplierProductId,
      productType: snapshot.productType,
      purchaseRequirements: snapshot.purchaseRequirements,
      quantity,
    },
    inputs,
  );
  if (!result.ok) throw new PaymentError(result.code, 422);
  if (snapshot.supplierId === 'canboso') {
    // A source price is not evidence for a selectable month's total. Keep
    // this blocked until a separately verified pricing contract exists.
    if (
      snapshot.supplierProductId === 'slot_chatgpt_business' ||
      snapshot.purchaseRequirements?.slotMonths ||
      inputs?.slotMonths !== undefined
    )
      throw new PaymentError('CANBOSO_VARIANT_PRICE_UNVERIFIED', 422);
    if (!repo.options.canbosoPurchaseEnabled)
      throw new PaymentError('CANBOSO_PURCHASE_DISABLED', 503);
    if (!repo.options.purchaseInputKeys)
      throw new PaymentError('PURCHASE_INPUT_ENCRYPTION_UNAVAILABLE', 503);
  }
  if (snapshot.supplierId === 'nghienai') {
    if (snapshot.productType === 'otp_rental')
      throw new PaymentError('NGHIENAI_UNSUPPORTED_PRODUCT_TYPE', 422);
    if (!repo.options.nghienaiPurchaseEnabled)
      throw new PaymentError('NGHIENAI_PURCHASE_DISABLED', 503);
    if (!repo.options.purchaseInputKeys)
      throw new PaymentError('PURCHASE_INPUT_ENCRYPTION_UNAVAILABLE', 503);
  }
  return result.inputs;
}
