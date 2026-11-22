import { createHash } from 'node:crypto';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { FulfillmentWriteDatabaseService } from '../../common/database/fulfillment-write-database.service.js';
import { requireOwner } from '../../common/database/admin-mutation.js';
import { customerId } from '../checkout/checkout.model.js';
import { FulfillmentV2Error } from '../../common/filters/http-errors.js';
import { openDelivery, type SealedDelivery } from './fulfillment-verifier.js';
import type { PurchaseRow } from './fulfillment.model.js';
import { refundBlocksFulfillment, requirePaid } from './fulfillment-eligibility.js';
import { requeueTelegramDelivery } from './telegram-delivery.service.js';
import { WebsiteDeliveryService } from './website-delivery.service.js';
import { HistoricalDeliveryService } from './historical-delivery.service.js';
import { telegramDeliveryStateSql } from './telegram-delivery.sql.js';

const MAX_DOWNLOAD_BYTES = 8 * 1024 * 1024;
function safeName(value: string) {
  return value.replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 120) || 'delivery';
}
function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function zipStore(entries: Record<string, Uint8Array>): Uint8Array {
  const encoder = new TextEncoder();
  const files = Object.entries(entries).map(([name, data]) => {
    const filename = encoder.encode(name),
      local = new Uint8Array(30 + filename.length + data.length),
      v = new DataView(local.buffer),
      crc = crc32(data);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, 20, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, data.length, true);
    v.setUint32(22, data.length, true);
    v.setUint16(26, filename.length, true);
    local.set(filename, 30);
    local.set(data, 30 + filename.length);
    return { filename, data, local, crc };
  });
  const locals = files.map((f) => f.local);
  let cursor = 0;
  const central: Uint8Array[] = [];
  for (const f of files) {
    const c = new Uint8Array(46 + f.filename.length),
      v = new DataView(c.buffer);
    v.setUint32(0, 0x02014b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 20, true);
    v.setUint32(16, f.crc, true);
    v.setUint32(20, f.data.length, true);
    v.setUint32(24, f.data.length, true);
    v.setUint16(28, f.filename.length, true);
    v.setUint32(42, cursor, true);
    c.set(f.filename, 46);
    central.push(c);
    cursor += f.local.length;
  }
  const centralSize = central.reduce((n, c) => n + c.length, 0),
    end = new Uint8Array(22),
    ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, cursor, true);
  const out = new Uint8Array(cursor + centralSize + 22);
  let at = 0;
  for (const p of [...locals, ...central, end]) {
    out.set(p, at);
    at += p.length;
  }
  if (out.length > MAX_DOWNLOAD_BYTES) throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
  return out;
}

@Injectable()
export class FulfillmentDeliveryService {
  constructor(
    @Inject(FulfillmentWriteDatabaseService)
    private readonly writer: FulfillmentWriteDatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(WebsiteDeliveryService) private readonly websiteDelivery: WebsiteDeliveryService,
    @Inject(HistoricalDeliveryService) private readonly historicalDelivery: HistoricalDeliveryService,
  ) {}
  private async payload(id: string, subject: string) {
    return this.writer.transaction(async (db) => {
      const owner = await customerId(db, subject);
      const row = (
        await db.query<PurchaseRow & SealedDelivery>(
          `SELECT p.*,d.ciphertext,d.nonce,d.auth_tag,d.key_version,d.delivery_count,d.delivery_hash
           FROM api_v2_supplier_purchases p JOIN api_v2_delivery_records d ON d.purchase_id=p.id
           JOIN api_v2_payments v ON v.id=p.payment_id AND v.customer_id=p.customer_id
           JOIN api_v2_checkout_intents q ON q.id=p.checkout_intent_id AND q.customer_id=p.customer_id
           WHERE p.id=$1 AND p.customer_id=$2 AND p.state='CONFIRMED' AND NOT p.needs_review
             AND d.state='SEALED' AND d.event_key=p.confirmed_event_key
             AND (v.mode='TEST' OR CASE WHEN q.owner_telegram_snapshot IS NULL THEN EXISTS(
               SELECT 1 FROM api_v2_website_deliveries a WHERE a.purchase_id=p.id AND a.delivery_id=d.id
                 AND a.state='PUBLISHED'
             ) ELSE 'DELIVERED'=(
               SELECT ${telegramDeliveryStateSql} FROM api_v2_telegram_delivery_parts t
               WHERE t.purchase_id=p.id AND t.delivery_id=d.id AND t.recipient=q.owner_telegram_snapshot
             ) END)
           FOR SHARE OF p`,
          [id, owner],
        )
      ).rows[0];
      if (!row) throw new NotFoundException();
      await requirePaid(db, row.payment_id, owner);
      if (await refundBlocksFulfillment(db, row.payment_id))
        throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
      return { row, items: openDelivery(this.config, row) };
    });
  }
  async download(id: string, subject: string, reply: FastifyReply) {
    const { row, items } = await this.payload(id, subject);
    const entries: Record<string, Uint8Array> = {
      'README.txt': new TextEncoder().encode('PhoStore delivery\n'),
    };
    items.forEach((item: string, i: number) => {
      entries['account_' + String(i + 1).padStart(2, '0') + '.txt'] = new TextEncoder().encode(
        item,
      );
    });
    const bytes = zipStore(entries);
    return reply
      .type('application/zip')
      .header('content-disposition', 'attachment; filename=delivery-' + safeName(row.id) + '.zip')
      .send(Buffer.from(bytes));
  }
  retry(id: string, subject: string, channel: 'WEBSITE' | 'TELEGRAM') {
    return this.writer.transaction(async (db) => {
      await requireOwner(db, subject);
      const eligible = (
        await db.query<PurchaseRow>(
          `SELECT p.* FROM api_v2_supplier_purchases p
           WHERE p.id=$1 AND p.state='CONFIRMED' AND NOT p.needs_review
             AND EXISTS (SELECT 1 FROM api_v2_delivery_records d WHERE d.purchase_id=p.id
               AND d.state='SEALED' AND d.event_key=p.confirmed_event_key)
           FOR UPDATE OF p`,
          [id],
        )
      ).rows[0];
      if (!eligible) {
        const exists = (await db.query('SELECT 1 FROM api_v2_supplier_purchases WHERE id=$1', [id]))
          .rows[0];
        if (!exists) return this.historicalDelivery.retry(db, id, subject);
        throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
      }
      if (channel === 'WEBSITE' && this.config.API_V2_FULFILLMENT_LIVE_ENABLED) {
        const published = await this.websiteDelivery.retry(db, id, subject);
        return {
          accepted: published,
          channel,
          dispatchState: published ? 'PUBLISHED' : 'BLOCKED',
          telegramSent: false,
          reason: published ? null : 'DELIVERY_RETRY_UNSAFE',
        };
      }
      if (channel === 'TELEGRAM' && this.config.API_V2_TELEGRAM_DELIVERY_ENABLED) {
        const accepted = await requeueTelegramDelivery(db, eligible, subject);
        return {
          accepted,
          channel,
          dispatchState: accepted ? 'QUEUED' : 'BLOCKED',
          telegramSent: false,
          reason: accepted ? null : 'DELIVERY_RETRY_UNSAFE',
        };
      }
      const result = await db.query(
        'INSERT INTO api_v2_delivery_retry_requests(purchase_id,channel,requested_by,dedupe_key) VALUES($1,$2,$3,$4) ON CONFLICT(dedupe_key) DO NOTHING RETURNING id',
        [id, channel, subject, `${id}:${channel}`],
      );
      if (this.config.API_V2_FULFILLMENT_SANDBOX_ENABLED && channel === 'TELEGRAM') {
        const retryId = result.rows[0]?.id;
        if (retryId) {
          const notificationHash = createHash('sha256')
            .update(`phostore:v2:sandbox-telegram:v1:${id}:${channel}`)
            .digest('hex');
          await db.query(
            `UPDATE api_v2_delivery_retry_requests
             SET dispatch_state='SANDBOX_SENT',notification_hash=$2,notified_at=now()
             WHERE id=$1`,
            [retryId, notificationHash],
          );
          return {
            accepted: true,
            channel,
            dispatchState: 'SANDBOX_SENT',
            telegramSent: true,
            reason: 'SANDBOX_PROVIDER',
          };
        }
        const existing = (
          await db.query<{ dispatch_state: string }>(
            'SELECT dispatch_state FROM api_v2_delivery_retry_requests WHERE dedupe_key=$1',
            [`${id}:${channel}`],
          )
        ).rows[0];
        if (existing?.dispatch_state === 'SANDBOX_SENT')
          return {
            accepted: false,
            channel,
            dispatchState: 'SANDBOX_SENT',
            telegramSent: true,
            reason: 'SANDBOX_PROVIDER',
          };
      }
      return {
        accepted: result.rows.length > 0,
        channel,
        dispatchState: 'BLOCKED',
        telegramSent: false,
        reason: 'V1_OWNER_ACTIVE',
      };
    });
  }
}
