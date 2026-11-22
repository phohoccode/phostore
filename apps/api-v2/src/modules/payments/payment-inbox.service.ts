import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { PaymentWriteDatabaseService } from '../../common/database/payment-write-database.service.js';
import { requireOwner } from '../../common/database/admin-mutation.js';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { parse } from '../checkout/checkout.model.js';
import {
  emptyPaymentBody,
  paymentColumns,
  paymentAudit,
  paymentOutbox,
  requirePaymentOwnership,
  type PaymentRow,
} from './payment.model.js';
import { PaymentWebhookVerifier, type VerifiedPaymentEvent } from './payment-verifier.js';

type InboxRow = {
  event_key: string;
  merchant_fingerprint: string;
  order_code: string;
  link_id: string;
  receipt_hash: string;
  amount_vnd: string;
  currency: string;
  remote_status: string;
  description: string | null;
  signature_verified: boolean;
  processed_at: Date | null;
  result: string | null;
};
type Reason =
  | 'OWNERSHIP_UNPROVEN'
  | 'AMOUNT_MISMATCH'
  | 'ASSOCIATION_MISMATCH'
  | 'PROVIDER_REVIEW'
  | 'LATE_OR_CLOSED_PAYMENT'
  | 'REFERENCE_REUSED'
  | 'ADDITIONAL_PAYMENT';
@Injectable()
export class PaymentInboxService {
  constructor(
    @Inject(PaymentWriteDatabaseService) private readonly database: PaymentWriteDatabaseService,
    @Inject(PaymentWebhookVerifier) private readonly verifier: PaymentWebhookVerifier,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}
  async ingest(raw: Buffer | undefined) {
    const fact = await this.verifier.verify(raw);
    // Receipt is committed before processing. A failed capture/audit/outbox can
    // be retried from durable verified evidence without resending remote money.
    await this.persist(fact);
    await this.database.transaction(async (db) => {
      await requirePaymentOwnership(db, this.verifier.merchant);
      await this.process(db, fact.eventKey);
    });
    return { code: '00', desc: 'success' };
  }
  private persist(f: VerifiedPaymentEvent) {
    return this.database.transaction(async (db) => {
      await requirePaymentOwnership(db, this.verifier.merchant);
      await db.query(
        `INSERT INTO api_v2_payment_inbox
        (event_key,merchant_fingerprint,raw_body_hash,order_code,link_id,receipt_hash,amount_vnd,currency,remote_status,description)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(event_key) DO NOTHING`,
        [
          f.eventKey,
          f.merchant,
          f.rawHash,
          f.orderCode,
          f.linkId,
          f.receiptHash,
          f.amount,
          f.currency,
          f.status,
          f.description,
        ],
      );
    });
  }
  private async process(db: ReadExecutor, eventKey: string) {
    const e = (
      await db.query<InboxRow>('SELECT * FROM api_v2_payment_inbox WHERE event_key=$1 FOR UPDATE', [
        eventKey,
      ])
    ).rows[0];
    if (!e || e.processed_at) return;
    const p = (
      await db.query<PaymentRow & { expired: boolean }>(
        `SELECT ${paymentColumns},expires_at<=clock_timestamp() AS expired FROM api_v2_payments WHERE order_code=$1 FOR UPDATE`,
        [e.order_code],
      )
    ).rows[0];
    if (!p) {
      await db.query(
        "UPDATE api_v2_payment_inbox SET processed_at=now(),result='UNKNOWN_ORDER' WHERE event_key=$1",
        [eventKey],
      );
      return;
    }
    let reason: Reason | null = null;
    if (
      !e.signature_verified ||
      e.merchant_fingerprint !== this.verifier.merchant ||
      p.merchant_fingerprint !== e.merchant_fingerprint ||
      e.currency !== 'VND' ||
      (p.provider_link_id && p.provider_link_id !== e.link_id) ||
      !e.description ||
      !(e.description === p.description || e.description.endsWith(' ' + p.description))
    )
      reason = 'ASSOCIATION_MISMATCH';
    else if (Number(e.amount_vnd) !== Number(p.amount_vnd)) reason = 'AMOUNT_MISMATCH';
    else if (e.remote_status !== 'PAID') reason = 'PROVIDER_REVIEW';
    else if (!p.provider_link_id || p.status === 'RESERVED') {
      if (this.config.API_V2_PAYMENT_LIVE_ENABLED && p.status === 'RESERVED' && !p.expired &&
          (await db.query(
            `SELECT 1 FROM api_v2_payment_dispatches WHERE payment_id=$1 AND operation='CREATE_LINK'
             AND state='REQUESTED' AND dispatched_at>=clock_timestamp()-interval '30 seconds'`, [p.id],
          )).rows.length) return;
      reason = 'OWNERSHIP_UNPROVEN';
    }
    else if (p.status !== 'PAID' && (p.expired || p.status === 'PAYMENT_REVIEW' || p.cancellation_state === 'CONFIRMED'))
      reason = 'LATE_OR_CLOSED_PAYMENT';
    if (e.remote_status === 'PAID') {
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
        'v2-receipt:' + e.receipt_hash,
      ]);
      const claimed = (
        await db.query<{ id: string }>('SELECT id FROM api_v2_payments WHERE receipt_hash=$1', [
          e.receipt_hash,
        ])
      ).rows[0];
      if (claimed && claimed.id !== p.id) reason = 'REFERENCE_REUSED';
      if (p.status === 'PAID' && p.receipt_hash !== e.receipt_hash) reason = 'ADDITIONAL_PAYMENT';
    }
    let result = 'DUPLICATE_RECEIPT';
    if (reason) {
      await db.query(
        `UPDATE api_v2_payments SET status=CASE WHEN status='PAID' THEN status ELSE 'PAYMENT_REVIEW' END,
        needs_review=true,updated_at=now() WHERE id=$1`,
        [p.id],
      );
      await db.query(
        'INSERT INTO api_v2_payment_reviews(event_key,payment_id,reason) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
        [eventKey, p.id, reason],
      );
      await paymentOutbox(db, p.id, 'RECONCILE_REQUIRED', eventKey);
      result = 'REVIEW';
    } else if (p.status !== 'PAID') {
      await db.query(
        `UPDATE api_v2_payments SET status='PAID',receipt_hash=$2,
          cancellation_state=CASE WHEN cancellation_state='REQUESTED' THEN 'REJECTED' ELSE cancellation_state END,
          updated_at=now() WHERE id=$1`,
        [p.id, e.receipt_hash],
      );
      await paymentOutbox(db, p.id, 'PAYMENT_CONFIRMED');
      result = 'PAID';
    }
    await paymentAudit(db, p.id, 'API_V2_PAYMENT_' + result);
    await db.query(
      'UPDATE api_v2_payment_inbox SET processed_at=now(),payment_id=$2,result=$3 WHERE event_key=$1',
      [eventKey, p.id, result],
    );
  }

  drain() {
    return this.database.transaction(async (db) => {
      await requirePaymentOwnership(db, this.verifier.merchant);
      const pending = (await db.query<{ event_key: string }>(
        `SELECT event_key FROM api_v2_payment_inbox
         WHERE merchant_fingerprint=$1 AND processed_at IS NULL
         ORDER BY received_at,event_key LIMIT 20 FOR UPDATE SKIP LOCKED`,
        [this.verifier.merchant],
      )).rows;
      for (const row of pending) await this.process(db, row.event_key);
    });
  }
  reconcile(id: string, body: unknown, subject: string) {
    parse(emptyPaymentBody, body);
    return this.database.transaction(async (db) => {
      await requireOwner(db, subject);
      await requirePaymentOwnership(db, this.verifier.merchant);
      const payment = (
        await db.query<{ order_code: string }>(
          'SELECT order_code FROM api_v2_payments WHERE id=$1',
          [id],
        )
      ).rows[0];
      if (!payment) throw new NotFoundException();
      // Local verified inbox only. No provider GET can independently declare PAID.
      const events = await db.query<{ event_key: string }>(
        `SELECT event_key FROM api_v2_payment_inbox WHERE order_code=$1
        AND processed_at IS NULL ORDER BY received_at,event_key LIMIT 20 FOR UPDATE SKIP LOCKED`,
        [payment.order_code],
      );
      for (const e of events.rows) await this.process(db, e.event_key);
      await paymentAudit(db, id, 'API_V2_PAYMENT_RECONCILED', subject);
      return { processed: events.rows.length, providerLookup: false, liveDispatch: false };
    });
  }

  reconcileSystem(id: string) {
    return this.database.transaction(async (db) => {
      await requirePaymentOwnership(db, this.verifier.merchant);
      const payment = (
        await db.query<{ order_code: string }>(
          'SELECT order_code FROM api_v2_payments WHERE id=$1',
          [id],
        )
      ).rows[0];
      if (!payment) return { resolved: false, reason: 'AGGREGATE_NOT_FOUND' as const };
      const events = await db.query<{ event_key: string }>(
        `SELECT event_key FROM api_v2_payment_inbox WHERE order_code=$1
         AND processed_at IS NULL ORDER BY received_at,event_key LIMIT 20 FOR UPDATE SKIP LOCKED`,
        [payment.order_code],
      );
      for (const event of events.rows) await this.process(db, event.event_key);
      await paymentAudit(db, id, 'API_V2_PAYMENT_RECONCILED_SYSTEM');
      const result = await db.query(
        `SELECT 1 FROM api_v2_payments p WHERE p.id=$1
         AND (p.status='PAID' OR p.cancellation_state='CONFIRMED') AND NOT p.needs_review
         AND NOT EXISTS(SELECT 1 FROM api_v2_payment_inbox e WHERE e.order_code=p.order_code AND e.processed_at IS NULL)`,
        [id],
      );
      return { resolved: result.rows.length > 0, reason: 'PROVIDER_LOOKUP_UNVERIFIED' as const };
    });
  }
}
