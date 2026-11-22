import type { WebsiteCartLineInput, WebsiteCartQuote } from '@sumistore/contracts';
import { type PurchaseInputs } from '@sumistore/contracts';
import type { DiscountQuote } from '@sumistore/contracts';
import { CustomerRepository } from '@sumistore/customer';
import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  availableStock,
  checkout,
  fingerprintSnapshot,
  validateCheckoutInputs,
} from './payment-intent.js';
import {
  checkDiscount,
  normalizeDiscountCode,
  rateLimitDiscount,
  type DiscountSnapshot,
} from './discounts.js';
import type { PaymentRepository } from './payment-repository.js';
import { PaymentError, canonicalProductReference, websiteCheckoutOwner } from './payment-shared.js';
import {
  checkoutInputFingerprint,
  parsePurchaseInputs,
  purchaseInputsSchema,
} from './purchase-inputs.js';
import type { SupplierFundingLine } from './supplier-funding.js';
export async function websiteQuote(
  repo: PaymentRepository,
  customerId: string,
  lines: WebsiteCartLineInput[],
  discountCode?: string,
): Promise<WebsiteCartQuote> {
  if (repo.options.purchaseRuntimeEnabled === false)
    throw new PaymentError('PURCHASE_RUNTIME_DISABLED', 503);
  if (!/^[0-9a-f-]{36}$/i.test(customerId)) throw new PaymentError('CUSTOMER_NOT_FOUND', 404);
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > 20)
    throw new PaymentError('INVALID_CART', 400);
  if (discountCode !== undefined) {
    await rateLimitDiscount(repo.pool, customerId, repo.now());
    discountCode = normalizeDiscountCode(discountCode);
  }
  const deduped = new Map<string, number>();
  const lineInputs = new Map<string, PurchaseInputs | undefined>();
  const sourceTerms = new Map<string, string>();
  const fundingLines: SupplierFundingLine[] = [];
  for (const line of lines) {
    if (
      !/^[0-9a-f-]{36}$/i.test(line.productId) ||
      !Number.isSafeInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > (repo.options.customer.quantityMax ?? 100)
    )
      throw new PaymentError('INVALID_QUANTITY', 400);
    const productId = canonicalProductReference(line.productId);
    const parsed = purchaseInputsSchema.optional().safeParse(line.purchaseInputs);
    if (!parsed.success) throw new PaymentError('INVALID_PURCHASE_INPUT', 400);
    const canonical = parsePurchaseInputs(parsed.data);
    if (
      deduped.has(productId) &&
      checkoutInputFingerprint(lineInputs.get(productId), repo.options.customer.callbackSecret) !==
        checkoutInputFingerprint(canonical, repo.options.customer.callbackSecret)
    )
      throw new PaymentError('CHECKOUT_CONFLICT', 409);
    lineInputs.set(productId, canonical);
    deduped.set(productId, (deduped.get(productId) ?? 0) + line.quantity);
  }
  if (
    [...deduped.values()].some((quantity) => quantity > (repo.options.customer.quantityMax ?? 100))
  )
    throw new PaymentError('INVALID_QUANTITY', 400);
  let discount: DiscountSnapshot | null = null;
  if (discountCode && deduped.size !== 1)
    throw new PaymentError('MULTI_ITEM_DISCOUNT_UNSUPPORTED', 422);
  const quoteLines = await repo.tx(async (c) => {
    await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    const repository = new CustomerRepository(c, repo.options.customer);
    const lines = [] as WebsiteCartQuote['lines'];
    // One MVCC snapshot covers every line and its stock holds.
    for (const [productId, quantity] of [...deduped.entries()].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const snapshot = await repository.checkoutSnapshot(productId, false);
      if (!snapshot) throw new PaymentError('PRODUCT_UNAVAILABLE', 422);
      validateCheckoutInputs(repo, snapshot, quantity, lineInputs.get(productId));
      fundingLines.push({
        supplierId: snapshot.supplierId || 'sumistore',
        quantity,
        costVnd: snapshot.costVnd,
      });
      sourceTerms.set(productId, fingerprintSnapshot(repo, snapshot));
      // A retry may need a fresh quote after the original response was lost.
      // Its own pending hold must not make the same checkout appear sold out.
      const ownOrder =
        repo.mode() === 'LIVE'
          ? (
              await c.query(
                `SELECT o.id FROM orders o JOIN payment_intents i ON i.order_id=o.id
           WHERE o.customer_id=$1 AND o.store_product_id=$2 AND o.quantity=$3
           AND i.mode='LIVE' AND i.sales_channel='WEBSITE' AND i.superseded_by IS NULL
           AND i.status IN ('CREATE_PENDING','CREATE_UNKNOWN','PENDING','PAYMENT_REVIEW')
           AND i.cancellation_state='NONE' ORDER BY i.created_at DESC LIMIT 1`,
                [customerId, productId, quantity],
              )
            ).rows[0]?.id
          : null;
      const stock =
        repo.mode() === 'LIVE'
          ? await availableStock(
              repo,
              c,
              snapshot.supplierProductId,
              snapshot.stockQty,
              ownOrder ?? null,
              snapshot.supplierOfferId,
            )
          : snapshot.stockQty;
      if (quantity > stock) throw new PaymentError('QUANTITY_UNAVAILABLE', 422);
      const lineTotal = BigInt(snapshot.unitPriceVnd) * BigInt(quantity);
      if (lineTotal > BigInt(Number.MAX_SAFE_INTEGER))
        throw new PaymentError('AMOUNT_OUT_OF_RANGE', 422);
      if (discountCode) {
        const cost = BigInt(snapshot.costVnd) * BigInt(quantity);
        if (cost > BigInt(Number.MAX_SAFE_INTEGER))
          throw new PaymentError('AMOUNT_OUT_OF_RANGE', 422);
        discount = await checkDiscount(c, {
          code: discountCode,
          customerId,
          productId,
          subtotal: Number(lineTotal),
          cost: Number(cost),
          minMarginBps: repo.options.customer.minMarginBps ?? 1000,
          now: repo.now(),
          ownOrderId: ownOrder,
        });
      }
      lines.push({
        productId,
        title: snapshot.title,
        quantity,
        unitPriceVnd: snapshot.unitPriceVnd,
        lineTotalVnd: Number(lineTotal),
        availableStock: stock,
        version: snapshot.version,
      });
    }
    return lines;
  });
  await repo.options.supplierFundingPreflight?.(fundingLines, repo.requestId());
  const subtotal = quoteLines.reduce((sum, line) => sum + line.lineTotalVnd, 0);
  discount = discount as DiscountSnapshot | null;
  const total = discount?.totalVnd ?? subtotal;
  if (!Number.isSafeInteger(total)) throw new PaymentError('AMOUNT_OUT_OF_RANGE', 422);
  const now = repo.now();
  const expiresAt = now.getTime() + 30_000;
  const singleLine = quoteLines.length === 1 ? quoteLines[0] : undefined;
  const quotePayload = singleLine
    ? Buffer.from(
        JSON.stringify({
          customerId: customerId.toLowerCase(),
          productId: singleLine.productId,
          quantity: singleLine.quantity,
          unitPriceVnd: singleLine.unitPriceVnd,
          version: singleLine.version,
          expiresAt,
          inputFingerprint: checkoutInputFingerprint(
            lineInputs.get(singleLine.productId),
            repo.options.customer.callbackSecret,
          ),
          sourceFingerprint: sourceTerms.get(singleLine.productId),
          discountCode: discount?.code ?? null,
          discount: discount
            ? {
                type: discount.type,
                value: discount.value,
                discountVnd: discount.discountVnd,
                subtotalVnd: discount.subtotalVnd,
                totalVnd: discount.totalVnd,
                revision: discount.revision,
              }
            : null,
        }),
      ).toString('base64url')
    : undefined;
  return {
    currency: 'VND',
    lines: quoteLines,
    totalVnd: total,
    subtotalVnd: subtotal,
    discountVnd: discount?.discountVnd ?? 0,
    appliedCode: discount
      ? ({
          code: discount.code,
          type: discount.type,
          value: discount.value,
          subtotalVnd: discount.subtotalVnd,
          discountVnd: discount.discountVnd,
          totalVnd: discount.totalVnd,
        } satisfies DiscountQuote)
      : null,
    quotedAt: now.toISOString(),
    expiresAt: new Date(expiresAt).toISOString(),
    ...(quotePayload
      ? { quoteToken: `${quotePayload}.${quoteSignature(repo, quotePayload)}` }
      : {}),
    checkoutAllowed: quoteLines.length === 1,
    checkoutBlockReason: quoteLines.length === 1 ? null : 'MULTI_ITEM_CHECKOUT_UNSUPPORTED',
  };
}

export async function websiteCheckout(
  repo: PaymentRepository,
  customerId: string,
  productId: string,
  idempotencyKey: string,
  quantity: number,
  quoteToken?: string,
  purchaseInputs?: PurchaseInputs,
  discountCode?: string,
  paymentMethod: 'PAYOS_QR' | 'WALLET' = 'PAYOS_QR',
  admitNewAttempt?: () => Promise<void>,
) {
  if (!/^[0-9a-f-]{36}$/i.test(customerId)) throw new PaymentError('CUSTOMER_NOT_FOUND', 404);
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(idempotencyKey))
    throw new PaymentError('INVALID_IDEMPOTENCY_KEY', 400);
  const quoted = quoteToken
    ? verifyQuote(repo, quoteToken, customerId, productId, quantity, purchaseInputs, discountCode)
    : undefined;
  return checkout(
    repo,
    canonicalProductReference(productId),
    websiteCheckoutOwner(customerId),
    idempotencyKey,
    quantity,
    undefined,
    customerId,
    quoted,
    purchaseInputs,
    discountCode,
    paymentMethod,
    admitNewAttempt,
  );
}

export function quoteSignature(repo: PaymentRepository, payload: string) {
  return createHmac('sha256', repo.options.customer.callbackSecret)
    .update(`website-quote:v1:${payload}`)
    .digest('base64url');
}

export function verifyQuote(
  repo: PaymentRepository,
  token: string,
  customerId: string,
  productId: string,
  quantity: number,
  inputs?: PurchaseInputs,
  discountCode?: string,
) {
  try {
    if (token.length > 2048) throw new Error();
    const [payload, signature, extra] = token.split('.');
    if (!payload || !signature || extra) throw new Error();
    const actual = Buffer.from(signature);
    const expected = Buffer.from(quoteSignature(repo, payload));
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error();
    const quote = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (
      quote.customerId !== customerId.toLowerCase() ||
      quote.productId !== canonicalProductReference(productId) ||
      quote.quantity !== quantity ||
      (quote.discountCode ?? null) !==
        (discountCode ? normalizeDiscountCode(discountCode) : null) ||
      (quote.inputFingerprint !== undefined &&
        quote.inputFingerprint !==
          checkoutInputFingerprint(inputs, repo.options.customer.callbackSecret)) ||
      !Number.isSafeInteger(quote.unitPriceVnd) ||
      quote.unitPriceVnd <= 0 ||
      !Number.isSafeInteger(quote.version) ||
      !Number.isSafeInteger(quote.expiresAt)
    )
      throw new Error();
    return quote as {
      unitPriceVnd: number;
      version: number;
      expiresAt: number;
      inputFingerprint?: string;
      sourceFingerprint?: string;
      discount?: {
        type: 'PERCENT' | 'FIXED_VND';
        value: number;
        discountVnd: number;
        subtotalVnd: number;
        totalVnd: number;
        revision: number;
      } | null;
    };
  } catch {
    throw new PaymentError('INVALID_QUOTE', 400);
  }
}
