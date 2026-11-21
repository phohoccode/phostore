import { createDecipheriv, createHash } from 'node:crypto';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { DatabaseService } from '../../common/database/database.service.js';
import { FulfillmentWriteDatabaseService } from '../../common/database/fulfillment-write-database.service.js';
import { requireOwner } from '../../common/database/admin-mutation.js';
import { customerId } from '../checkout/checkout.model.js';
import { FulfillmentV2Error } from '../../common/filters/http-errors.js';
import { deliveryAad } from './fulfillment-verifier.js';
import type { PurchaseRow } from './fulfillment.model.js';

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
    @Inject(DatabaseService) private readonly reader: DatabaseService,
    @Inject(FulfillmentWriteDatabaseService)
    private readonly writer: FulfillmentWriteDatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}
  private async payload(id: string, subject: string) {
    return this.reader.read(async (db) => {
      const owner = await customerId(db, subject);
      const row = (
        await db.query<
          PurchaseRow & {
            ciphertext: Buffer;
            nonce: Buffer;
            auth_tag: Buffer;
            delivery_count: number;
          }
        >(
          'SELECT p.*,d.ciphertext,d.nonce,d.auth_tag,d.delivery_count FROM api_v2_supplier_purchases p JOIN api_v2_delivery_records d ON d.purchase_id=p.id WHERE p.id=$1 AND p.customer_id=$2 AND p.state=$3 AND NOT p.needs_review',
          [id, owner, 'CONFIRMED'],
        )
      ).rows[0];
      if (!row || !this.config.API_V2_FULFILLMENT_ENCRYPTION_KEY) throw new NotFoundException();
      try {
        const decipher = createDecipheriv(
          'aes-256-gcm',
          Buffer.from(this.config.API_V2_FULFILLMENT_ENCRYPTION_KEY, 'base64'),
          row.nonce,
        );
        decipher.setAuthTag(row.auth_tag);
        decipher.setAAD(Buffer.from(deliveryAad(row)));
        const items = JSON.parse(
          Buffer.concat([decipher.update(row.ciphertext), decipher.final()]).toString('utf8'),
        );
        if (
          !Array.isArray(items) ||
          items.length !== row.delivery_count ||
          items.some((x) => typeof x !== 'string' || x.length > 8192)
        )
          throw new Error();
        return { row, items };
      } catch {
        throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
      }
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
        await db.query(
          `SELECT p.id FROM api_v2_supplier_purchases p
           WHERE p.id=$1 AND p.state='CONFIRMED' AND NOT p.needs_review
             AND EXISTS (SELECT 1 FROM api_v2_delivery_records d WHERE d.purchase_id=p.id AND d.state='SEALED')`,
          [id],
        )
      ).rows[0];
      if (!eligible) {
        const exists = (await db.query('SELECT 1 FROM api_v2_supplier_purchases WHERE id=$1', [id]))
          .rows[0];
        if (!exists) throw new NotFoundException();
        throw new FulfillmentV2Error('PURCHASE_REVIEW_REQUIRED');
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
