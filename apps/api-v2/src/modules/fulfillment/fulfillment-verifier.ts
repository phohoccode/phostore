import { createHash, createHmac, timingSafeEqual, createCipheriv, randomBytes } from 'node:crypto';
import { Inject, Injectable, BadRequestException } from '@nestjs/common';
import type { z } from 'zod';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { FulfillmentV2Error } from '../../common/filters/http-errors.js';
import { evidenceSchema, type PurchaseRow } from './fulfillment.model.js';

export const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export type VerifiedEvidence = z.infer<typeof evidenceSchema> & {
  rawHash: string;
  eventHash: string;
  payloadHash: string;
};
export const deliveryAad = (
  p: Pick<PurchaseRow, 'id' | 'customer_id' | 'operation_key' | 'dispatch_token'>,
) => JSON.stringify(['api-v2-delivery-v1', p.id, p.customer_id, p.operation_key, p.dispatch_token]);

/** Internal relay protocol, NOT a signature protocol claimed for any supplier. */
@Injectable()
export class FulfillmentEvidenceVerifier {
  constructor(@Inject(API_V2_CONFIG) private readonly config: ApiV2Config) {}
  verify(
    raw: Buffer | undefined,
    signature: string | undefined,
    timestamp: string | undefined,
  ): VerifiedEvidence {
    if (!this.config.API_V2_FULFILLMENT_ENABLED || !this.config.API_V2_FULFILLMENT_EVIDENCE_SECRET)
      throw new FulfillmentV2Error('FULFILLMENT_DISABLED');
    if (!raw?.length || raw.length > 65536) throw new BadRequestException();
    if (
      !timestamp ||
      !/^\d{10}$/.test(timestamp) ||
      Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 ||
      !signature ||
      !/^[a-f0-9]{64}$/.test(signature)
    )
      throw new FulfillmentV2Error('EVIDENCE_INVALID_SIGNATURE');
    const expected = createHmac('sha256', this.config.API_V2_FULFILLMENT_EVIDENCE_SECRET)
      .update('phostore:v2:fulfillment-evidence:v1\n' + timestamp + '\n')
      .update(raw)
      .digest();
    if (!timingSafeEqual(Buffer.from(signature, 'hex'), expected))
      throw new FulfillmentV2Error('EVIDENCE_INVALID_SIGNATURE');
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
    } catch {
      throw new BadRequestException();
    }
    const parsed = evidenceSchema.safeParse(value);
    if (!parsed.success) throw new BadRequestException();
    return {
      ...parsed.data,
      rawHash: digest(raw),
      eventHash: digest('v2-relay:' + parsed.data.eventId),
      payloadHash: digest(JSON.stringify(parsed.data)),
    };
  }
  seal(items: readonly string[], p: PurchaseRow) {
    const plaintext = JSON.stringify(items),
      nonce = randomBytes(12);
    const cipher = createCipheriv(
      'aes-256-gcm',
      Buffer.from(this.config.API_V2_FULFILLMENT_ENCRYPTION_KEY!, 'base64'),
      nonce,
    );
    cipher.setAAD(Buffer.from(deliveryAad(p)));
    return {
      ciphertext: Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]),
      nonce,
      authTag: cipher.getAuthTag(),
      keyVersion: this.config.API_V2_FULFILLMENT_KEY_VERSION,
      hash: digest(plaintext),
      count: items.length,
    };
  }
}
