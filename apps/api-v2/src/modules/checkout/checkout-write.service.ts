import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { parsePurchaseInputs, purchaseInputsSchema } from '@sumistore/payments';
import { normalizePurchaseInputs, type PurchaseInputs } from '@sumistore/contracts';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { CheckoutWriteDatabaseService } from '../../common/database/checkout-write-database.service.js';
import { DatabaseService } from '../../common/database/database.service.js';
import { CheckoutError } from '../../common/filters/http-errors.js';
import { CheckoutQuoteService } from './checkout-quote.service.js';
import {
  checkoutSubject,
  createInput,
  customerId,
  digest,
  intentDto,
  parse,
  productSnapshot,
  heldQuantity,
  type CheckoutProduct,
  type CheckoutCustomer,
  type IntentRow,
} from './checkout.model.js';
import { checkoutProductSql } from './checkout-product.sql.js';
import { evaluateDiscount, normalizeDiscountCode } from './checkout-discount.js';
import { purchaseInputFingerprint, readPurchaseInputs, storePurchaseInputs, validateCheckoutPurchaseInputs } from './checkout-purchase-inputs.js';

const websiteKey = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const websiteCheckout = z.object({
  productId: z.string().transform((id) => id.replace(/^product-/i, '').toLowerCase()).pipe(z.uuid()).optional(),
  productToken: z.string().regex(/^p[A-Za-z0-9_-]{18}$/).optional(),
  quantity: z.number().int().min(1).max(100).default(1),
  quoteToken: z.string().min(1).max(2048).optional(),
  idempotencyKey: websiteKey.optional(),
  checkoutKey: websiteKey.optional(),
  discountCode: z.string().max(64).optional(),
  purchaseInputs: purchaseInputsSchema.optional(),
}).strict()
  .refine((body) => Boolean(body.productId) !== Boolean(body.productToken))
  .refine((body) => Boolean(body.idempotencyKey) !== Boolean(body.checkoutKey))
  .refine((body) => !body.quoteToken || !!body.productId);

type QuoteClaims = ReturnType<CheckoutQuoteService['verify']>;
type CheckoutTerms = {
  productId: string; quantity: number; discountCode: string | undefined;
  quote?: QuoteClaims; purchaseInputs?: PurchaseInputs | undefined;
};

const safeColumns =
  'id,customer_id,payload_hash,store_product_id,product_title_snapshot,product_version_snapshot,quantity,unit_price_vnd,total_vnd,created_at,quote_expires_at,discount_snapshot';
const activeReservation = `EXISTS(SELECT 1 FROM api_v2_checkout_stock_reservations r
  WHERE r.intent_id=api_v2_checkout_intents.id AND r.released_at IS NULL
    AND r.expires_at>clock_timestamp()) AS stock_reserved`;
@Injectable()
export class CheckoutWriteService {
  constructor(
    @Inject(CheckoutWriteDatabaseService) private readonly writer: CheckoutWriteDatabaseService,
    @Inject(DatabaseService) private readonly reader: DatabaseService,
    @Inject(CheckoutQuoteService) private readonly quotes: CheckoutQuoteService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}
  async websiteCreate(input: unknown, subject: CheckoutCustomer) {
    const body = parse(websiteCheckout, input);
    const productId = body.productId ?? await this.resolveProductToken(body.productToken!);
    const discountCode = body.discountCode === undefined ? undefined : normalizeDiscountCode(body.discountCode);
    const quote = body.quoteToken ? this.quotes.verify(body.quoteToken, subject) : undefined;
    if (quote && (quote.productId !== productId || quote.quantity !== body.quantity ||
      quote.discount?.code !== discountCode)) throw new BadRequestException('INVALID_QUOTE');
    return this.persist(
      subject,
      body.idempotencyKey ?? body.checkoutKey!,
      digest(JSON.stringify(['website', productId, body.quantity, discountCode ?? null])),
      { productId, quantity: body.quantity, discountCode, purchaseInputs: parsePurchaseInputs(body.purchaseInputs), ...(quote ? { quote } : {}) },
    );
  }

  private async resolveProductToken(token: string) {
    const secret = this.config.API_V2_CHECKOUT_PRODUCT_TOKEN_SECRET;
    if (!secret) throw new CheckoutError('PRODUCT_UNAVAILABLE');
    const candidate = await this.reader.read(async (db) => {
      const result = await db.query<{ id: string }>('SELECT id FROM store_products ORDER BY id LIMIT 10001');
      if (result.rows.length > 10000) return undefined;
      const supplied = Buffer.from(token);
      return result.rows.find(({ id }) => {
        const signature = createHmac('sha256', secret).update(id).digest('base64url').slice(0, 18);
        return timingSafeEqual(supplied, Buffer.from('p' + signature));
      });
    });
    if (!candidate) throw new CheckoutError('PRODUCT_UNAVAILABLE');
    return candidate.id;
  }
  async create(input: unknown, subject: CheckoutCustomer) {
    const q = parse(createInput, input);
    const claims = this.quotes.verify(q.quoteToken, subject);
    return this.persist(subject, q.idempotencyKey, digest(q.quoteToken), {
      productId: claims.productId, quantity: claims.quantity, discountCode: claims.discount?.code,
      quote: claims, purchaseInputs: parsePurchaseInputs(q.purchaseInputs),
    });
  }

  private async persist(subject: CheckoutCustomer, idempotencyKey: string, payloadHash: string, terms: CheckoutTerms) {
    if (!this.config.API_V2_CHECKOUT_ENABLED) throw new CheckoutError('CHECKOUT_DISABLED');
    const inputs = normalizePurchaseInputs(terms.purchaseInputs);
    if (terms.quote && terms.quote.inputFingerprint !== purchaseInputFingerprint(this.config, inputs))
      throw new CheckoutError('QUOTE_INVALID');
    // Stable across signing-key rotation and separate from every V1 request-key namespace.
    const actor = checkoutSubject(subject);
    const requestHash = digest(JSON.stringify(['api-v2-checkout', actor, idempotencyKey]));
    const transaction = () =>
      this.writer.transaction(async (db) => {
        const owner = await customerId(db, subject);
        await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [requestHash]);
        const existing = (
          await db.query<IntentRow & { stock_reserved: boolean }>(
            `SELECT ${safeColumns},${activeReservation}
             FROM api_v2_checkout_intents WHERE request_hash=$1`,
            [requestHash],
          )
        ).rows[0];
        if (existing) {
          if (existing.customer_id !== owner || existing.payload_hash !== payloadHash)
            throw new CheckoutError('IDEMPOTENCY_CONFLICT');
          const originalInputs = await readPurchaseInputs(db, this.config, existing.id, owner);
          if (JSON.stringify(originalInputs) !== JSON.stringify(inputs))
            throw new CheckoutError('IDEMPOTENCY_CONFLICT');
          // Expiry/price/stock apply to new creation, not replay of a committed snapshot.
          return intentDto(existing, existing.stock_reserved);
        }
        if (terms.quote && terms.quote.exp <= Math.floor(Date.now() / 1000))
          throw new CheckoutError('QUOTE_EXPIRED');
        // Serialize all V2 intents for a product. The writer role receives only
        // UPDATE(version), which is sufficient for a row lock and cannot change price.
        await db.query('SELECT id FROM store_products WHERE id=$1 FOR UPDATE', [terms.productId]);
        const product = (
          await db.query<CheckoutProduct>(checkoutProductSql, [
            terms.productId,
            Math.min(60, this.config.API_V2_STOCK_MAX_AGE_SECONDS),
          ])
        ).rows[0];
        if (!product) throw new CheckoutError('PRODUCT_UNAVAILABLE');
        const held = await heldQuantity(db, terms.productId);
        const snapshot = productSnapshot(product, terms.quantity, held);
        if (terms.quote && snapshot.fingerprint !== terms.quote.fingerprint)
          throw new CheckoutError('QUOTE_STALE');
        const validatedInputs = validateCheckoutPurchaseInputs(this.config, snapshot.binding, terms.quantity, inputs);
        const discount = terms.discountCode
          ? await evaluateDiscount(db, this.config, terms.discountCode, owner, snapshot)
          : null;
        if (discount && terms.quote && digest(JSON.stringify(discount)) !== terms.quote.discount?.fingerprint)
          throw new CheckoutError('QUOTE_STALE');
        const now = Math.floor(Date.now() / 1000);
        const expires = terms.quote?.exp ?? now + 120;
        if (expires <= now) throw new CheckoutError('QUOTE_EXPIRED');
        const id = randomUUID();
        const row = (await db.query<IntentRow>(
          `INSERT INTO api_v2_checkout_intents
        (id,customer_id,request_hash,payload_hash,store_product_id,product_title_snapshot,product_version_snapshot,
          quantity,unit_price_vnd,total_vnd,supplier_binding_snapshot,quote_expires_at,discount_snapshot,owner_telegram_snapshot,
          delivery_metadata_snapshot)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,to_timestamp($12),$13::jsonb,$14,$15::jsonb)
         RETURNING ${safeColumns}`,
          [
            id, owner, requestHash, payloadHash, snapshot.productId, snapshot.title,
            snapshot.version, snapshot.quantity, snapshot.unitPriceVnd,
            discount?.totalVnd ?? snapshot.totalVnd, JSON.stringify(snapshot.binding),
            expires, discount ? JSON.stringify(discount) : null,
            typeof subject === 'string' ? null : subject.subject,
            JSON.stringify(snapshot.deliveryMetadata),
          ],
        )).rows[0]!;
        if (validatedInputs) await storePurchaseInputs(db, this.config, id, owner, validatedInputs);
        await db.query(
          `INSERT INTO api_v2_checkout_stock_reservations(intent_id,store_product_id,quantity,expires_at)
           VALUES($1,$2,$3,$4)`,
          [id, snapshot.productId, snapshot.quantity, new Date(expires * 1000)],
        );
        await db.query(
          `INSERT INTO audit_logs(actor_subject,action,aggregate_type,aggregate_id,metadata)
        VALUES($1,'API_V2_CHECKOUT_INTENT_CREATED','API_V2_CHECKOUT_INTENT',$2,
          jsonb_build_object('source','api-v2','owner','API_V2','paymentEnabled',false))`,
          [actor, id],
        );
        return intentDto(row, true);
      });
    // Only this DB-only, atomic operation is retried. No remote payment/purchase exists.
    for (let attempt = 0; ; attempt++) {
      try {
        return await transaction();
      } catch (error) {
        if (
          !(error instanceof CheckoutError) ||
          error.safeCode !== 'CHECKOUT_RETRY_REQUIRED' ||
          attempt >= 2
        )
          throw error;
      }
    }
  }
  detail(id: string, subject: string) {
    return this.reader.read(async (db) => {
      const owner = await customerId(db, subject);
      const row = (
        await db.query<IntentRow & { stock_reserved: boolean }>(
          `SELECT ${safeColumns},${activeReservation} FROM api_v2_checkout_intents WHERE id=$1 AND customer_id=$2`,
          [id, owner],
        )
      ).rows[0];
      if (!row) throw new NotFoundException();
      return intentDto(row, row.stock_reserved);
    });
  }
}
