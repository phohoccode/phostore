import { randomUUID } from 'node:crypto';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { CheckoutWriteDatabaseService } from '../../common/database/checkout-write-database.service.js';
import { DatabaseService } from '../../common/database/database.service.js';
import { CheckoutError } from '../../common/filters/http-errors.js';
import { CheckoutQuoteService } from './checkout-quote.service.js';
import {
  createInput,
  customerId,
  digest,
  intentDto,
  parse,
  productSnapshot,
  type CheckoutProduct,
  type IntentRow,
} from './checkout.model.js';
import { checkoutProductSql } from './checkout-product.sql.js';

const safeColumns =
  'id,customer_id,payload_hash,store_product_id,product_title_snapshot,product_version_snapshot,quantity,unit_price_vnd,total_vnd,created_at,quote_expires_at';
@Injectable()
export class CheckoutWriteService {
  constructor(
    @Inject(CheckoutWriteDatabaseService) private readonly writer: CheckoutWriteDatabaseService,
    @Inject(DatabaseService) private readonly reader: DatabaseService,
    @Inject(CheckoutQuoteService) private readonly quotes: CheckoutQuoteService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}
  async create(input: unknown, subject: string) {
    if (!this.config.API_V2_CHECKOUT_ENABLED) throw new CheckoutError('CHECKOUT_DISABLED');
    const q = parse(createInput, input);
    const claims = this.quotes.verify(q.quoteToken, subject);
    // Stable across signing-key rotation and separate from every V1 request-key namespace.
    const requestHash = digest(JSON.stringify(['api-v2-checkout', subject, q.idempotencyKey]));
    const payloadHash = digest(q.quoteToken);
    const transaction = () =>
      this.writer.transaction(async (db) => {
        const owner = await customerId(db, subject);
        await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [requestHash]);
        const existing = (
          await db.query<IntentRow>(
            `SELECT ${safeColumns} FROM api_v2_checkout_intents WHERE request_hash=$1`,
            [requestHash],
          )
        ).rows[0];
        if (existing) {
          if (existing.customer_id !== owner || existing.payload_hash !== payloadHash)
            throw new CheckoutError('IDEMPOTENCY_CONFLICT');
          // Expiry/price/stock apply to new creation, not replay of a committed snapshot.
          return intentDto(existing);
        }
        if (claims.exp <= Math.floor(Date.now() / 1000)) throw new CheckoutError('QUOTE_EXPIRED');
        // Serialize all V2 intents for a product. The writer role receives only
        // UPDATE(version), which is sufficient for a row lock and cannot change price.
        await db.query('SELECT id FROM store_products WHERE id=$1 FOR UPDATE', [claims.productId]);
        const product = (
          await db.query<CheckoutProduct>(checkoutProductSql, [
            claims.productId,
            Math.min(60, this.config.API_V2_STOCK_MAX_AGE_SECONDS),
          ])
        ).rows[0];
        if (!product) throw new CheckoutError('PRODUCT_UNAVAILABLE');
        const snapshot = productSnapshot(product, claims.quantity);
        if (snapshot.fingerprint !== claims.fingerprint) throw new CheckoutError('QUOTE_STALE');
        if (claims.exp <= Math.floor(Date.now() / 1000)) throw new CheckoutError('QUOTE_EXPIRED');
        const id = randomUUID();
        const row = (
          await db.query<IntentRow>(
            `INSERT INTO api_v2_checkout_intents
        (id,customer_id,request_hash,payload_hash,store_product_id,product_title_snapshot,product_version_snapshot,
          quantity,unit_price_vnd,total_vnd,supplier_binding_snapshot,quote_expires_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,to_timestamp($12)) RETURNING ${safeColumns}`,
            [
              id,
              owner,
              requestHash,
              payloadHash,
              snapshot.productId,
              snapshot.title,
              snapshot.version,
              snapshot.quantity,
              snapshot.unitPriceVnd,
              snapshot.totalVnd,
              JSON.stringify(snapshot.binding),
              claims.exp,
            ],
          )
        ).rows[0]!;
        await db.query(
          `INSERT INTO audit_logs(actor_subject,action,aggregate_type,aggregate_id,metadata)
        VALUES($1,'API_V2_CHECKOUT_INTENT_CREATED','API_V2_CHECKOUT_INTENT',$2,
          jsonb_build_object('source','api-v2','owner','API_V2','paymentEnabled',false))`,
          [subject, id],
        );
        return intentDto(row);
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
        await db.query<IntentRow>(
          `SELECT ${safeColumns} FROM api_v2_checkout_intents WHERE id=$1 AND customer_id=$2`,
          [id, owner],
        )
      ).rows[0];
      if (!row) throw new NotFoundException();
      return intentDto(row);
    });
  }
}
