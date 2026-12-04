import type { PoolClient } from 'pg';
import { createHmac } from 'node:crypto';
import { validatePurchaseInputs, type PurchaseInputs } from '@sumistore/contracts';
import { CustomerRepository } from '@sumistore/customer';
import type { PaymentRepository } from './payment-repository.js';
import { PaymentError } from './payment-shared.js';
import {
  checkDiscount,
  normalizeDiscountCode,
  rateLimitDiscount,
  type DiscountSnapshot,
} from './discounts.js';
import type { SupplierFundingLine } from './supplier-funding.js';

export type CheckoutSnapshot = NonNullable<
  Awaited<ReturnType<CustomerRepository['checkoutSnapshot']>>
>;

/** Applies website/customer rate limiting and normalizes coupon codes before checkout lookup. */
export async function prepareCheckoutDiscountCode(
  repo: PaymentRepository,
  discountCode: string | undefined,
  customerId?: string,
): Promise<string | undefined> {
  if (discountCode === undefined) return undefined;
  if (repo.channel() !== 'WEBSITE' || !customerId)
    throw new PaymentError('DISCOUNT_NOT_APPLICABLE');
  await rateLimitDiscount(repo.pool, customerId, repo.now());
  return normalizeDiscountCode(discountCode);
}

/** Validates coupon applicability, cost floor, and quoted discount snapshot inside checkout tx. */
export async function applyCheckoutDiscountInTx(input: {
  c: PoolClient;
  repo: PaymentRepository;
  discountCode: string | undefined;
  quotedDiscount?: { discountVnd: number; revision: number } | null | undefined;
  customerId: string;
  snapshot: CheckoutSnapshot;
  quantity: number;
  subtotal: bigint;
}): Promise<DiscountSnapshot | null> {
  const { c, repo, discountCode, quotedDiscount, customerId, snapshot, quantity, subtotal } = input;
  if (!discountCode) return null;
  if (!quotedDiscount) throw new PaymentError('INVALID_QUOTE', 400);
  const cost = BigInt(snapshot.costVnd) * BigInt(quantity);
  if (cost > BigInt(Number.MAX_SAFE_INTEGER)) throw new PaymentError('AMOUNT_OUT_OF_RANGE');
  const discount = await checkDiscount(c, {
    code: normalizeDiscountCode(discountCode),
    customerId,
    productId: snapshot.shopId,
    subtotal: Number(subtotal),
    cost: Number(cost),
    minMarginBps: repo.options.customer.minMarginBps ?? 1000,
    now: repo.now(),
    reserve: true,
  });
  if (
    quotedDiscount.discountVnd !== discount.discountVnd ||
    quotedDiscount.revision !== discount.revision
  )
    throw new PaymentError('QUOTE_CHANGED', 409);
  return discount;
}

/** Runs real-time supplier stock and balance preflight checks before opening a checkout tx. */
export async function runCheckoutPreflights(
  repo: PaymentRepository,
  productToken: string,
  quantity: number,
) {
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
  return availability;
}

export function fingerprintSnapshot(repo: PaymentRepository, snapshot: CheckoutSnapshot) {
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
  snapshot: CheckoutSnapshot,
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
  if (snapshot.supplierId === 'lehai') {
    if (snapshot.purchaseRequirements?.slotMonths || inputs?.slotMonths !== undefined)
      throw new PaymentError('LEHAI_VARIANT_PRICE_UNVERIFIED', 422);
    if (!repo.options.lehaiPurchaseEnabled)
      throw new PaymentError('LEHAI_PURCHASE_DISABLED', 503);
    if (!repo.options.purchaseInputKeys)
      throw new PaymentError('PURCHASE_INPUT_ENCRYPTION_UNAVAILABLE', 503);
  }
  return result.inputs;
}
