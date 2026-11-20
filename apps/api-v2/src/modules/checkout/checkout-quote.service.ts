import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { DatabaseService } from '../../common/database/database.service.js';
import { CheckoutError } from '../../common/filters/http-errors.js';
import {
  customerId,
  digest,
  parse,
  productSnapshot,
  quoteInput,
  type CheckoutProduct,
} from './checkout.model.js';
import { checkoutProductSql } from './checkout-product.sql.js';

const claims = z
  .object({
    v: z.literal(1),
    aud: z.literal('api-v2-checkout'),
    subjectHash: z.string().regex(/^[a-f0-9]{64}$/),
    productId: z.string().uuid(),
    quantity: z.number().int().min(1).max(100),
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    iat: z.number().int().nonnegative(),
    exp: z.number().int().nonnegative(),
  })
  .strict();
@Injectable()
export class CheckoutQuoteService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}
  private signature(payload: string) {
    if (!this.config.API_V2_CHECKOUT_QUOTE_SECRET) throw new ServiceUnavailableException();
    return createHmac('sha256', this.config.API_V2_CHECKOUT_QUOTE_SECRET)
      .update('phostore:checkout:v1:' + payload)
      .digest();
  }
  verify(token: string, subject: string) {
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
      parsed.data.subjectHash !== digest('api-v2:' + subject) ||
      parsed.data.exp - parsed.data.iat !== 120 ||
      parsed.data.iat > Math.floor(Date.now() / 1000) + 5
    )
      throw new CheckoutError('QUOTE_INVALID');
    return parsed.data;
  }
  async quote(input: unknown, subject: string) {
    const q = parse(quoteInput, input);
    return this.database.read(async (db) => {
      await customerId(db, subject);
      const product = (
        await db.query<CheckoutProduct>(checkoutProductSql, [
          q.productId,
          Math.min(60, this.config.API_V2_STOCK_MAX_AGE_SECONDS),
        ])
      ).rows[0];
      if (!product) throw new CheckoutError('PRODUCT_UNAVAILABLE');
      const snapshot = productSnapshot(product, q.quantity);
      const iat = Math.floor(Date.now() / 1000);
      const payload = Buffer.from(
        JSON.stringify({
          v: 1,
          aud: 'api-v2-checkout',
          subjectHash: digest('api-v2:' + subject),
          productId: q.productId,
          quantity: q.quantity,
          fingerprint: snapshot.fingerprint,
          iat,
          exp: iat + 120,
        }),
      ).toString('base64url');
      return {
        quoteToken: payload + '.' + this.signature(payload).toString('base64url'),
        product: { id: snapshot.productId, title: snapshot.title, version: snapshot.version },
        quantity: q.quantity,
        unitPriceVnd: snapshot.unitPriceVnd,
        totalVnd: snapshot.totalVnd,
        currency: 'VND',
        expiresAt: new Date((iat + 120) * 1000).toISOString(),
        stockReserved: false,
        paymentEnabled: false,
      };
    });
  }
}
