import { createHmac, timingSafeEqual } from 'node:crypto';
import { HttpException, Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { WebsiteCartQuote } from '@sumistore/contracts';
import { z } from 'zod';
import { parsePurchaseInputs, purchaseInputsSchema } from '@sumistore/payments';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { DatabaseService, type ReadExecutor } from '../../common/database/database.service.js';
import { CheckoutWriteDatabaseService } from '../../common/database/checkout-write-database.service.js';
import { CheckoutError } from '../../common/filters/http-errors.js';
import {
  checkoutSubject,
  customerId,
  digest,
  parse,
  productSnapshot,
  heldQuantity,
  quoteInput,
  type CheckoutProduct,
  type CheckoutCustomer,
} from './checkout.model.js';
import { checkoutProductSql } from './checkout-product.sql.js';
import { discountView, evaluateDiscount, normalizeDiscountCode, normalizedDiscountCode } from './checkout-discount.js';
import { purchaseInputFingerprint, validateCheckoutPurchaseInputs } from './checkout-purchase-inputs.js';
import { normalizePurchaseInputs, type PurchaseInputs } from '@sumistore/contracts';

const claims = z
  .object({
    v: z.literal(1),
    aud: z.literal('api-v2-checkout'),
    subjectHash: z.string().regex(/^[a-f0-9]{64}$/),
    productId: z.string().uuid(),
    quantity: z.number().int().min(1).max(100),
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    inputFingerprint: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    discount: z.object({
      code: z.string().regex(normalizedDiscountCode),
      fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    }).strict().optional(),
    iat: z.number().int().nonnegative(),
    exp: z.number().int().nonnegative(),
  })
  .strict();
const websiteCart = z.object({
  items: z.array(z.object({
    productId: z.string().transform((id) => id.replace(/^product-/i, '').toLowerCase()).pipe(z.uuid()),
    quantity: z.number().int().min(1).max(100),
    purchaseInputs: purchaseInputsSchema.optional(),
  }).strict()).min(1).max(20),
  discountCode: z.string().max(64).optional(),
}).strict();

function cartError(code: string, status: number) {
  return new HttpException(code, status);
}

@Injectable()
export class CheckoutQuoteService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(CheckoutWriteDatabaseService) private readonly writer: CheckoutWriteDatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}
  private signature(payload: string) {
    if (!this.config.API_V2_CHECKOUT_QUOTE_SECRET) throw new ServiceUnavailableException();
    return createHmac('sha256', this.config.API_V2_CHECKOUT_QUOTE_SECRET)
      .update('phostore:checkout:v1:' + payload)
      .digest();
  }
  verify(token: string, subject: CheckoutCustomer) {
    const parts = token.split('.');
    if (
      parts.length !== 2 ||
      !/^[A-Za-z0-9_-]+$/.test(parts[0]!) ||
      !/^[A-Za-z0-9_-]{43}$/.test(parts[1]!)
    )
      throw new CheckoutError('QUOTE_INVALID');
    const expected = this.signature(parts[0]!);
    const supplied = Buffer.from(parts[1]!, 'base64url');
    if (
      supplied.length !== expected.length ||
      !timingSafeEqual(expected, supplied) ||
      supplied.toString('base64url') !== parts[1]
    )
      throw new CheckoutError('QUOTE_INVALID');
    let parsed: ReturnType<typeof claims.safeParse>;
    try {
      parsed = claims.safeParse(JSON.parse(Buffer.from(parts[0]!, 'base64url').toString('utf8')));
    } catch {
      throw new CheckoutError('QUOTE_INVALID');
    }
    if (
      !parsed.success ||
      parsed.data.subjectHash !== digest('api-v2:' + checkoutSubject(subject)) ||
      ![30, 120].includes(parsed.data.exp - parsed.data.iat) ||
      parsed.data.iat > Math.floor(Date.now() / 1000) + 5
    )
      throw new CheckoutError('QUOTE_INVALID');
    return parsed.data;
  }
  async quote(input: unknown, subject: CheckoutCustomer) {
    const q = parse(quoteInput, input);
    const code = await this.rateLimitedDiscount(q.discountCode, subject);
    return this.database.read(async (db) => {
      const owner = await customerId(db, subject);
      const { snapshot } = await this.readSnapshot(db, q.productId, q.quantity);
      const inputs = validateCheckoutPurchaseInputs(this.config, snapshot.binding, q.quantity, parsePurchaseInputs(q.purchaseInputs));
      const discount = code ? await evaluateDiscount(db, this.config, code, owner, snapshot) : null;
      const iat = Math.floor(Date.now() / 1000);
      return {
        quoteToken: this.sign(subject, snapshot, discount, iat, 120, inputs),
        product: { id: snapshot.productId, title: snapshot.title, version: snapshot.version },
        quantity: q.quantity,
        unitPriceVnd: snapshot.unitPriceVnd,
        totalVnd: discount?.totalVnd ?? snapshot.totalVnd,
        ...(discount ? { subtotalVnd: discount.subtotalVnd, discountVnd: discount.discountVnd,
          appliedCode: discountView(discount) } : {}),
        currency: 'VND',
        expiresAt: new Date((iat + 120) * 1000).toISOString(),
        stockReserved: false,
        paymentEnabled: false,
      };
    });
  }

  async quoteWebsiteCart(input: unknown, subject: string): Promise<WebsiteCartQuote> {
    if (!this.config.API_V2_CHECKOUT_ENABLED) throw new CheckoutError('CHECKOUT_DISABLED');
    const parsed = websiteCart.safeParse(input);
    if (!parsed.success) throw cartError('INVALID_CART', 400);
    const code = await this.rateLimitedDiscount(parsed.data.discountCode, subject);
    const quantities = new Map<string, number>();
    const inputsByProduct = new Map<string, PurchaseInputs | undefined>();
    for (const item of parsed.data.items) {
      const inputs = normalizePurchaseInputs(parsePurchaseInputs(item.purchaseInputs));
      if (inputsByProduct.has(item.productId) && JSON.stringify(inputsByProduct.get(item.productId)) !== JSON.stringify(inputs))
        throw cartError('CHECKOUT_CONFLICT', 409);
      inputsByProduct.set(item.productId, inputs);
      const quantity = (quantities.get(item.productId) ?? 0) + item.quantity;
      if (quantity > 100) throw cartError('INVALID_QUANTITY', 400);
      quantities.set(item.productId, quantity);
    }
    if (code && quantities.size !== 1) throw cartError('MULTI_ITEM_DISCOUNT_UNSUPPORTED', 422);
    return this.database.read(async (db) => {
      const owner = await customerId(db, subject);
      const lines: WebsiteCartQuote['lines'] = [];
      let single: ReturnType<typeof productSnapshot> | undefined;
      let subtotal = 0;
      for (const [productId, quantity] of [...quantities].sort(([a], [b]) => a.localeCompare(b))) {
        const { snapshot, availableStock } = await this.readSnapshot(db, productId, quantity);
        validateCheckoutPurchaseInputs(this.config, snapshot.binding, quantity, inputsByProduct.get(productId));
        single = snapshot;
        subtotal += snapshot.totalVnd;
        if (!Number.isSafeInteger(subtotal)) throw cartError('AMOUNT_OUT_OF_RANGE', 422);
        lines.push({
          productId, title: snapshot.title, quantity, unitPriceVnd: snapshot.unitPriceVnd,
          lineTotalVnd: snapshot.totalVnd, availableStock, version: snapshot.version,
        });
      }
      if (lines.length !== 1) single = undefined;
      const discount = code && single ? await evaluateDiscount(db, this.config, code, owner, single) : null;
      const iat = Math.floor(Date.now() / 1000);
      return {
        currency: 'VND', lines, subtotalVnd: subtotal, totalVnd: discount?.totalVnd ?? subtotal,
        discountVnd: discount?.discountVnd ?? 0, appliedCode: discountView(discount),
        quotedAt: new Date(iat * 1000).toISOString(),
        expiresAt: new Date((iat + 30) * 1000).toISOString(),
        ...(single ? { quoteToken: this.sign(subject, single, discount, iat, 30, inputsByProduct.get(single.productId)) } : {}),
        checkoutAllowed: !!single,
        checkoutBlockReason: single ? null : 'MULTI_ITEM_CHECKOUT_UNSUPPORTED',
      };
    });
  }

  private async readSnapshot(db: ReadExecutor, id: string, quantity: number) {
    const product = (await db.query<CheckoutProduct>(checkoutProductSql, [
      id, Math.min(60, this.config.API_V2_STOCK_MAX_AGE_SECONDS),
    ])).rows[0];
    if (!product) throw new CheckoutError('PRODUCT_UNAVAILABLE');
    const held = this.config.API_V2_CHECKOUT_ENABLED ? await heldQuantity(db, id) : 0;
    return {
      snapshot: productSnapshot(product, quantity, held),
      availableStock: product.stock_quantity === null ? null : product.stock_quantity - held,
    };
  }

  private sign(
    subject: CheckoutCustomer,
    snapshot: ReturnType<typeof productSnapshot>,
    discount: Awaited<ReturnType<typeof evaluateDiscount>> | null,
    issued: number,
    ttl: number,
    inputs?: PurchaseInputs,
  ) {
    const payload = Buffer.from(JSON.stringify({
      v: 1, aud: 'api-v2-checkout', subjectHash: digest('api-v2:' + checkoutSubject(subject)),
      productId: snapshot.productId, quantity: snapshot.quantity, fingerprint: snapshot.fingerprint,
      inputFingerprint: purchaseInputFingerprint(this.config, inputs),
      ...(discount ? { discount: { code: discount.code, fingerprint: digest(JSON.stringify(discount)) } } : {}),
      iat: issued, exp: issued + ttl,
    })).toString('base64url');
    return payload + '.' + this.signature(payload).toString('base64url');
  }

  private async rateLimitedDiscount(code: string | undefined, subject: CheckoutCustomer) {
    if (code === undefined) return undefined;
    if (typeof subject !== 'string') throw new CheckoutError('DISCOUNT_NOT_APPLICABLE');
    const count = await this.writer.transaction(async (db) => {
      const owner = await customerId(db, subject);
      const result = await db.query<{ request_count: number }>(
        `INSERT INTO api_v2_checkout_discount_rate_limits AS r(customer_id,bucket_start,request_count)
         VALUES($1,date_trunc('minute',clock_timestamp()),1)
         ON CONFLICT(customer_id) DO UPDATE SET
           bucket_start=GREATEST(r.bucket_start,EXCLUDED.bucket_start),
           request_count=CASE WHEN r.bucket_start<EXCLUDED.bucket_start THEN 1
                              ELSE LEAST(r.request_count+1,21) END
         RETURNING request_count`,
        [owner],
      );
      return result.rows[0]!.request_count;
    }, 'READ COMMITTED');
    if (count > 20) throw new CheckoutError('DISCOUNT_RATE_LIMITED');
    return normalizeDiscountCode(code);
  }
}
