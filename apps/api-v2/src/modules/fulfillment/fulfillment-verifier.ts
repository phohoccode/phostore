import { createHash, createHmac, timingSafeEqual, createCipheriv, randomBytes } from 'node:crypto';
import { Inject, Injectable, BadRequestException } from '@nestjs/common';
import type { z } from 'zod';
import { decryptUtf8, encryptUtf8, fulfillmentKey, type EncryptedValue } from '@sumistore/security';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { FulfillmentV2Error } from '../../common/filters/http-errors.js';
import { evidenceSchema, type PurchaseRow } from './fulfillment.model.js';
import { fulfillmentKeyring } from './fulfillment-keyring.js';
import type { ReadExecutor } from '../../common/database/database.service.js';

export const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export function entitlementFingerprints(config: ApiV2Config, items: readonly string[]) {
  const { keyring } = fulfillmentKeyring(config);
  return [...new Set(Object.values(keyring).flatMap((key) =>
    items.map((item) => createHmac('sha256', Buffer.from(key, 'base64')).update(item).digest('hex')),
  ))].sort();
}
export async function lockEntitlements(db: ReadExecutor, fingerprints: readonly string[]) {
  await db.query(
    `SELECT pg_advisory_xact_lock(lock_key) FROM (
       SELECT DISTINCT hashtextextended('v2-entitlement:'||fingerprint,0) AS lock_key
       FROM unnest($1::text[]) AS items(fingerprint) ORDER BY lock_key
     ) ordered`,
    [fingerprints],
  );
}
export type VerifiedEvidence = z.infer<typeof evidenceSchema> & {
  rawHash: string;
  eventHash: string;
  payloadHash: string;
};
export const deliveryAad = (
  p: Pick<PurchaseRow, 'id' | 'customer_id' | 'operation_key' | 'dispatch_token'>,
) => JSON.stringify(['api-v2-delivery-v1', p.id, p.customer_id, p.operation_key, p.dispatch_token]);
type ReferenceOwner = Pick<PurchaseRow, 'id' | 'supplier_id' | 'dispatch_token'>;
const referenceAad = (p: ReferenceOwner) =>
  JSON.stringify(['api-v2-supplier-reference-v1', p.id, p.supplier_id, p.dispatch_token]);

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
    const { currentKeyVersion, keyring } = fulfillmentKeyring(this.config);
    const plaintext = JSON.stringify(items),
      nonce = randomBytes(12);
    const cipher = createCipheriv(
      'aes-256-gcm',
      Buffer.from(fulfillmentKey(keyring, currentKeyVersion), 'base64'),
      nonce,
    );
    cipher.setAAD(Buffer.from(deliveryAad(p)));
    return {
      ciphertext: Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]),
      nonce,
      authTag: cipher.getAuthTag(),
      keyVersion: currentKeyVersion,
      hash: digest(plaintext),
      count: items.length,
    };
  }
  sealReference(reference: string, p: ReferenceOwner) {
    const { currentKeyVersion, keyring } = fulfillmentKeyring(this.config);
    return encryptUtf8(reference, fulfillmentKey(keyring, currentKeyVersion), currentKeyVersion, referenceAad(p));
  }
  openReference(value: EncryptedValue, p: ReferenceOwner) {
    const { keyring } = fulfillmentKeyring(this.config);
    return decryptUtf8(value, fulfillmentKey(keyring, value.keyVersion), referenceAad(p));
  }
}

export type SealedDelivery = {
  ciphertext: Buffer;
  nonce: Buffer;
  auth_tag: Buffer;
  key_version: string;
  delivery_hash: string;
  delivery_count: number;
};

export function openDelivery(config: ApiV2Config, row: PurchaseRow & SealedDelivery): string[] {
  try {
    const { keyring } = fulfillmentKeyring(config);
    const plaintext = decryptUtf8(
      {
        ciphertext: row.ciphertext.toString('base64'),
        nonce: row.nonce.toString('base64'),
        authTag: row.auth_tag.toString('base64'),
        keyVersion: row.key_version,
      },
      fulfillmentKey(keyring, row.key_version),
      deliveryAad(row),
    );
    const items: unknown = JSON.parse(plaintext);
    if (
      digest(plaintext) !== row.delivery_hash ||
      !Array.isArray(items) ||
      items.length !== row.delivery_count ||
      items.some((item) => typeof item !== 'string' || item.length < 1 || item.length > 8192)
    )
      throw new Error('INVALID_DELIVERY');
    return items;
  } catch {
    throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
  }
}
