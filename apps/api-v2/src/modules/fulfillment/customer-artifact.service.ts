import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import {
  buildCustomerArtifact,
  attachmentDisposition,
  type DeliverySnapshot,
} from '@sumistore/fulfillment';
import { decryptUtf8, fulfillmentKey } from '@sumistore/security';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { FulfillmentWriteDatabaseService } from '../../common/database/fulfillment-write-database.service.js';
import { customerId } from '../checkout/checkout.model.js';
import { FulfillmentV2Error } from '../../common/filters/http-errors.js';
import { fulfillmentKeyring } from './fulfillment-keyring.js';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { refundBlocksFulfillment, requirePaid } from './fulfillment-eligibility.js';
import type { PurchaseRow } from './fulfillment.model.js';
import { openDelivery, type SealedDelivery } from './fulfillment-verifier.js';
import { telegramDeliveryStateSql } from './telegram-delivery.sql.js';
import { historicalArtifactPartsSql } from '../orders/order-delivery.sql.js';

const orderId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const publicCode = /^[A-Za-z0-9_-]{1,128}$/;

@Injectable()
export class CustomerArtifactService {
  constructor(
    @Inject(FulfillmentWriteDatabaseService)
    private readonly writer: FulfillmentWriteDatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}

  async download(referenceValue: string, subject: string, forceZip: boolean, reply: FastifyReply) {
    if (!publicCode.test(referenceValue)) throw new NotFoundException();
    const document = await this.writer.transaction(async (db) => {
      const owner = await customerId(db, subject);
      const row = (
        await db.query<Record<string, unknown>>(
          `SELECT o.*,f.ciphertext,f.nonce,f.auth_tag,f.key_version
         FROM orders o
         JOIN fulfillments f ON f.order_id=o.id
           AND f.owner_telegram_snapshot IS NOT DISTINCT FROM o.owner_telegram_snapshot
           AND f.state='DELIVERED'
         WHERE o.customer_id=$1::uuid
           AND (o.public_code=$2 OR o.id=$3::uuid)
           AND o.payment_state='PAID' AND o.purchase_state='PURCHASED'
           AND o.fulfillment_state='DELIVERED' AND o.refund_state='NONE'
           AND ${historicalArtifactPartsSql}
         FOR SHARE OF o,f`,
          [owner, referenceValue, orderId.test(referenceValue) ? referenceValue : null],
        )
      ).rows[0];
      if (!row) return this.nativeArtifact(db, owner, referenceValue, forceZip);
      try {
        const { keyring } = fulfillmentKeyring(this.config);
        const raw = decryptUtf8(
          {
            ciphertext: Buffer.from(row.ciphertext as Buffer).toString('base64'),
            nonce: Buffer.from(row.nonce as Buffer).toString('base64'),
            authTag: Buffer.from(row.auth_tag as Buffer).toString('base64'),
            keyVersion: String(row.key_version),
          },
          fulfillmentKey(keyring, String(row.key_version)),
          `${String(row.id)}:${String(row.owner_telegram_snapshot)}`,
        );
        const payload = JSON.parse(raw);
        const metadata =
          row.delivery_metadata_snapshot && typeof row.delivery_metadata_snapshot === 'object'
            ? row.delivery_metadata_snapshot
            : {};
        const artifact = buildCustomerArtifact(
          {
            public_code: String(row.public_code),
            product_title_snapshot: String(row.product_title_snapshot ?? 'Sản phẩm'),
            quantity: Number(row.quantity),
            total_snapshot_vnd: String(row.total_snapshot_vnd),
            created_at: row.created_at as string,
            delivery_metadata_snapshot: metadata as DeliverySnapshot['delivery_metadata_snapshot'],
          },
          payload,
          forceZip,
        );
        await db.query(
          `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
           VALUES('CUSTOMER_ZIP_GENERATED','order',$1,'{"source":"api-v2"}'::jsonb)`,
          [row.id],
        );
        return artifact;
      } catch {
        throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
      }
    });
    return reply
      .type(document.mimeType)
      .header('content-disposition', attachmentDisposition(document.filename))
      .send(Buffer.from(document.content));
  }

  private async nativeArtifact(db: ReadExecutor, owner: string, reference: string, forceZip: boolean) {
    if (!this.config.API_V2_FULFILLMENT_ENABLED || !this.config.API_V2_PAYMENT_ENABLED)
      throw new NotFoundException();
    const row = (await db.query<PurchaseRow & SealedDelivery & DeliverySnapshot>(
      `SELECT s.*,d.ciphertext,d.nonce,d.auth_tag,d.key_version,d.delivery_hash,d.delivery_count,
         'V2-'||p.order_code AS public_code,c.product_title_snapshot,p.amount_vnd AS total_snapshot_vnd,
         c.created_at,c.delivery_metadata_snapshot
       FROM api_v2_payments p JOIN api_v2_checkout_intents c
         ON c.id=p.checkout_intent_id AND c.customer_id=p.customer_id
       JOIN api_v2_supplier_purchases s ON s.payment_id=p.id AND s.customer_id=p.customer_id
       JOIN api_v2_delivery_records d ON d.purchase_id=s.id AND d.event_key=s.confirmed_event_key
       WHERE p.customer_id=$1 AND (p.id=$3 OR 'V2-'||p.order_code=$2)
         AND s.state='CONFIRMED' AND NOT s.needs_review AND d.state='SEALED' AND d.delivery_count=s.quantity
         AND (p.mode='TEST' OR CASE WHEN c.owner_telegram_snapshot IS NULL THEN EXISTS(
           SELECT 1 FROM api_v2_website_deliveries a WHERE a.purchase_id=s.id AND a.delivery_id=d.id
             AND a.state='PUBLISHED'
         ) ELSE 'DELIVERED'=(
           SELECT ${telegramDeliveryStateSql} FROM api_v2_telegram_delivery_parts t
           WHERE t.purchase_id=s.id AND t.delivery_id=d.id AND t.recipient=c.owner_telegram_snapshot
         ) END)
       FOR SHARE OF s`,
      [owner, reference, orderId.test(reference) ? reference : null],
    )).rows[0];
    if (!row) throw new NotFoundException();
    await requirePaid(db, row.payment_id, owner);
    if (await refundBlocksFulfillment(db, row.payment_id))
      throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
    let artifact: ReturnType<typeof buildCustomerArtifact>;
    try {
      artifact = buildCustomerArtifact(row, openDelivery(this.config, row), forceZip);
    } catch {
      throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
    }
    await db.query(
      `INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata)
       VALUES('CUSTOMER_ARTIFACT_GENERATED','API_V2_PURCHASE',$1,'{"source":"api-v2"}'::jsonb)`,
      [row.id],
    );
    return artifact;
  }
}
