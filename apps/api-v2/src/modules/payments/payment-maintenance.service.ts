import { Inject, Injectable } from '@nestjs/common';
import { PayosCreateError, type PayosFact } from '@sumistore/payos';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { PaymentWriteDatabaseService } from '../../common/database/payment-write-database.service.js';
import { PaymentProviderService } from './payment-provider.service.js';
import { PaymentInboxService } from './payment-inbox.service.js';
import { paymentAudit, paymentOutbox, requireLivePaymentApproval, requirePaymentOwnership } from './payment.model.js';

type Operation = 'CREATE_LINK' | 'CANCEL_LINK' | 'LOOKUP_LINK';
type Claim = {
  id: string;
  order_code: string;
  amount_vnd: string;
  provider_link_id: string | null;
  description: string;
  expires_at: Date;
  dispatch_token: string;
  operation: Operation;
};
type LookupClaim = Claim & { lookup_attempts: number };

@Injectable()
export class PaymentMaintenanceService {
  constructor(
    @Inject(PaymentWriteDatabaseService) private readonly writer: PaymentWriteDatabaseService,
    @Inject(PaymentProviderService) private readonly provider: PaymentProviderService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(PaymentInboxService) private readonly inbox: PaymentInboxService,
  ) {}

  async run(assertLease: (db: ReadExecutor) => Promise<void>) {
    if (!this.config.API_V2_PAYMENT_ENABLED) return { expired: 0, issued: 0, cancellations: 0 };
    const merchant = this.provider.merchant;
    let issued = 0;
    let cancellations = 0;
    if (merchant) {
      for (let i = 0; i < 10; i++) {
        const cancellation = await this.claim('CANCEL_LINK', merchant, assertLease);
        if (cancellation && await this.cancel(cancellation, merchant, assertLease)) cancellations++;
        const creation = await this.claim('CREATE_LINK', merchant, assertLease);
        if (creation && await this.create(creation, merchant)) issued++;
        if (!cancellation && !creation) break;
      }
      for (let i = 0; i < 10; i++) {
        const claim = await this.claimLookup(merchant, assertLease);
        if (!claim) break;
        if (await this.recover(claim, merchant)) cancellations++;
      }
    }
    const expired = await this.expire();
    await this.inbox.drain();
    return { expired, issued, cancellations };
  }

  private expire() {
    return this.writer.transaction(async (db) => {
      const local = (await db.query<{ id: string; checkout_intent_id: string }>(
        `WITH due AS (
           SELECT p.id FROM api_v2_payments p
           WHERE p.status='RESERVED' AND p.provider_link_id IS NULL
             AND p.cancellation_state='NONE' AND NOT p.needs_review
             AND p.expires_at<=clock_timestamp()
             AND NOT EXISTS(SELECT 1 FROM api_v2_payment_dispatches d WHERE d.payment_id=p.id)
             AND NOT EXISTS(SELECT 1 FROM api_v2_payment_inbox e
                             WHERE e.order_code=p.order_code AND e.remote_status='PAID')
           ORDER BY p.expires_at,p.id LIMIT 100 FOR UPDATE OF p SKIP LOCKED
         )
         UPDATE api_v2_payments p SET cancellation_state='REQUESTED',
           cancellation_requested_at=clock_timestamp(),cancellation_reason='EXPIRY',updated_at=now()
         FROM due WHERE p.id=due.id
         RETURNING p.id,p.checkout_intent_id`,
      )).rows;
      for (const row of local) {
        await db.query(
          `UPDATE api_v2_payments SET cancellation_state='CONFIRMED',updated_at=now()
           WHERE id=$1 AND cancellation_state='REQUESTED'`, [row.id],
        );
        await db.query(
          `UPDATE api_v2_checkout_stock_reservations SET released_at=clock_timestamp()
           WHERE intent_id=$1 AND released_at IS NULL`, [row.checkout_intent_id],
        );
        await paymentAudit(db, row.id, 'API_V2_PAYMENT_EXPIRED');
      }
      const review = (await db.query<{ id: string }>(
        `WITH due AS (
           SELECT p.id FROM api_v2_payments p
           WHERE p.status IN ('RESERVED','PENDING') AND p.cancellation_state<>'CONFIRMED'
             AND p.expires_at<=clock_timestamp()
             AND NOT EXISTS(SELECT 1 FROM api_v2_payments local
                            WHERE local.id=p.id AND local.cancellation_state='REQUESTED'
                              AND local.cancellation_reason='EXPIRY')
           ORDER BY expires_at,id LIMIT 100 FOR UPDATE OF p SKIP LOCKED
         )
         UPDATE api_v2_payments p SET status='PAYMENT_REVIEW',needs_review=true,updated_at=now()
         FROM due WHERE p.id=due.id RETURNING p.id`,
      )).rows;
      for (const row of review) {
        await paymentOutbox(db, row.id, 'RECONCILE_REQUIRED', 'expiration');
        await paymentAudit(db, row.id, 'API_V2_PAYMENT_EXPIRED');
      }
      return local.length + review.length;
    });
  }

  private claim(operation: Operation, merchant: string, assertLease: (db: ReadExecutor) => Promise<void>) {
    return this.writer.transaction(async (db) => {
      await assertLease(db);
      await requirePaymentOwnership(db, merchant);
      await requireLivePaymentApproval(db, merchant);
      const eligible = operation === 'CREATE_LINK'
        ? `p.status='RESERVED' AND p.provider_link_id IS NULL
           AND p.cancellation_state='NONE' AND NOT p.needs_review
           AND p.expires_at>clock_timestamp()+interval '5 seconds'
           AND EXISTS(SELECT 1 FROM api_v2_payment_outbox o WHERE o.payment_id=p.id AND o.kind='CREATE_LINK')`
        : `p.status='PENDING' AND p.provider_link_id IS NOT NULL
           AND p.cancellation_state='REQUESTED' AND NOT p.needs_review`;
      const row = (await db.query<Claim>(
        `WITH picked AS (
           SELECT p.id FROM api_v2_payments p WHERE p.merchant_fingerprint=$1 AND p.mode='LIVE' AND ${eligible}
             AND NOT EXISTS(SELECT 1 FROM api_v2_payment_dispatches d WHERE d.payment_id=p.id AND d.operation=$2)
           ORDER BY p.created_at,p.id LIMIT 1 FOR UPDATE OF p SKIP LOCKED
         ), fenced AS (
           INSERT INTO api_v2_payment_dispatches(payment_id,operation,dispatch_token)
           SELECT id,$2,gen_random_uuid() FROM picked
           ON CONFLICT(payment_id,operation) DO NOTHING
           RETURNING payment_id,dispatch_token,operation
         )
         SELECT p.id,p.order_code,p.amount_vnd,p.provider_link_id,p.description,p.expires_at,f.dispatch_token,f.operation
         FROM fenced f JOIN api_v2_payments p ON p.id=f.payment_id`,
        [merchant, operation],
      )).rows[0];
      if (row) await paymentAudit(db, row.id, 'API_V2_PAYMENT_' + operation + '_DISPATCHED', null, true);
      return row;
    });
  }

  private async create(claim: Claim, merchant: string) {
    let link: Awaited<ReturnType<PaymentProviderService['create']>>;
    try {
      link = await this.provider.create({
        orderCode: Number(claim.order_code), amount: Number(claim.amount_vnd),
        description: claim.description, expiresAt: claim.expires_at,
      });
    } catch (error) {
      const reason = error instanceof PayosCreateError && error.diagnostics.outcome === 'rejected'
        && error.diagnostics.providerCode !== '231' ? 'create-rejected' : 'create-unknown';
      await this.review(claim, merchant, reason);
      return false;
    }
    return this.writer.transaction(async (db) => {
      await requirePaymentOwnership(db, merchant);
      const updated = await db.query(
        `UPDATE api_v2_payments p SET provider_link_id=$3,status='PENDING',updated_at=now()
         WHERE p.id=$1 AND p.status='RESERVED' AND p.provider_link_id IS NULL
           AND p.merchant_fingerprint=$4 AND p.expires_at>clock_timestamp() AND NOT p.needs_review
           AND EXISTS(SELECT 1 FROM api_v2_payment_dispatches d
             WHERE d.payment_id=p.id AND d.dispatch_token=$2 AND d.operation='CREATE_LINK')
         RETURNING p.id`,
        [claim.id, claim.dispatch_token, link.paymentLinkId, merchant],
      );
      if (!updated.rows.length) {
        await this.markDispatch(db, claim, 'REVIEW', 'create-commit-conflict');
        await paymentOutbox(db, claim.id, 'RECONCILE_REQUIRED', 'create-commit-conflict');
        return false;
      }
      await db.query(
        `INSERT INTO api_v2_payment_instructions(payment_id,qr_payload,checkout_url)
         VALUES($1,$2,$3)`, [claim.id, link.qrCode, link.checkoutUrl],
      );
      await this.markDispatch(db, claim, 'COMPLETED');
      await paymentAudit(db, claim.id, 'API_V2_PAYMENT_LINK_CREATED');
      return true;
    });
  }

  private async cancel(
    claim: Claim, merchant: string, assertLease: (db: ReadExecutor) => Promise<void>,
  ) {
    let fact: PayosFact;
    try {
      fact = await this.provider.lookup(Number(claim.order_code));
      if (cancellationMatches(claim, merchant, fact) && fact.status === 'PENDING') {
        const allowed = await this.writer.transaction(async (db) => {
          await assertLease(db);
          await requirePaymentOwnership(db, merchant);
          await requireLivePaymentApproval(db, merchant);
          return (await db.query(
            `SELECT 1 FROM api_v2_payments p JOIN api_v2_payment_dispatches d ON d.payment_id=p.id
             WHERE p.id=$1 AND p.merchant_fingerprint=$2 AND p.provider_link_id=$3
               AND p.status='PENDING' AND p.cancellation_state='REQUESTED'
               AND p.receipt_hash IS NULL AND NOT p.needs_review
               AND d.operation='CANCEL_LINK' AND d.dispatch_token=$4 AND d.state='REQUESTED'
               AND d.lookup_attempts=0 AND NOT EXISTS(SELECT 1 FROM api_v2_payment_inbox e
                 WHERE e.order_code=p.order_code AND e.merchant_fingerprint=$2 AND e.remote_status='PAID')
             FOR UPDATE OF p`,
            [claim.id, merchant, claim.provider_link_id, claim.dispatch_token],
          )).rows.length > 0;
        });
        if (!allowed) return false;
        fact = await this.provider.cancel(Number(claim.order_code));
      }
    } catch {
      await this.review(claim, merchant, 'cancel-unknown');
      return false;
    }
    if (!cancellationMatches(claim, merchant, fact) || !['CANCELED', 'EXPIRED'].includes(fact.status)) {
      await this.review(claim, merchant, 'cancel-unverified');
      return false;
    }
    return this.writer.transaction(async (db) => {
      await requirePaymentOwnership(db, merchant);
      const confirmed = await this.recordCancellation(db, claim, merchant);
      await this.markDispatch(db, claim, confirmed ? 'COMPLETED' : 'REVIEW', confirmed ? null : 'cancel-commit-conflict');
      return confirmed;
    });
  }

  private claimLookup(merchant: string, assertLease: (db: ReadExecutor) => Promise<void>) {
    return this.writer.transaction(async (db) => {
      await assertLease(db);
      await requirePaymentOwnership(db, merchant);
      await requireLivePaymentApproval(db, merchant);
      // Seed a separate durable lookup fence for normal PENDING payments.
      await db.query(
        `INSERT INTO api_v2_payment_dispatches(payment_id,operation,dispatch_token)
         SELECT p.id,'LOOKUP_LINK',gen_random_uuid()
         FROM api_v2_payments p
         WHERE p.merchant_fingerprint=$1 AND p.mode='LIVE' AND p.status='PENDING'
           AND p.provider_link_id IS NOT NULL AND p.cancellation_state='NONE' AND NOT p.needs_review
           AND NOT EXISTS(SELECT 1 FROM api_v2_payment_dispatches d
                          WHERE d.payment_id=p.id AND d.operation='LOOKUP_LINK')
         ON CONFLICT(payment_id,operation) DO NOTHING`,
        [merchant],
      );
      await db.query(
        `UPDATE api_v2_payment_dispatches d SET lookup_after=clock_timestamp()
         FROM api_v2_payments p
         WHERE d.payment_id=p.id AND d.operation='LOOKUP_LINK' AND d.state='REQUESTED'
           AND d.lookup_attempts=0 AND p.merchant_fingerprint=$1 AND p.mode='LIVE'
           AND p.status='PENDING' AND p.provider_link_id IS NOT NULL
           AND p.cancellation_state='NONE' AND NOT p.needs_review`,
        [merchant],
      );
      return (await db.query<LookupClaim>(
        `WITH due AS (
           SELECT d.payment_id,d.operation FROM api_v2_payment_dispatches d
           JOIN api_v2_payments p ON p.id=d.payment_id
           WHERE d.state<>'COMPLETED' AND d.lookup_attempts<3 AND d.lookup_after<=clock_timestamp()
             AND d.last_error IS DISTINCT FROM 'create-rejected'
             AND p.merchant_fingerprint=$1 AND p.mode='LIVE' AND p.status<>'PAID'
             AND p.cancellation_state<>'CONFIRMED'
           ORDER BY d.lookup_after,d.payment_id,d.operation LIMIT 1 FOR UPDATE OF d SKIP LOCKED
         ), claimed AS (
           UPDATE api_v2_payment_dispatches d
           SET lookup_attempts=d.lookup_attempts+1,
               lookup_after=clock_timestamp()+interval '60 seconds'
           FROM due WHERE d.payment_id=due.payment_id AND d.operation=due.operation
           RETURNING d.payment_id,d.operation,d.lookup_attempts,d.dispatch_token
         )
         SELECT p.id,p.order_code,p.amount_vnd,p.provider_link_id,p.description,p.expires_at,
                c.operation,c.lookup_attempts,c.dispatch_token
         FROM claimed c JOIN api_v2_payments p ON p.id=c.payment_id`, [merchant],
      )).rows[0];
    });
  }

  private async recover(claim: LookupClaim, merchant: string) {
    let fact: PayosFact;
    try {
      fact = await this.provider.lookup(Number(claim.order_code));
    } catch {
      if (claim.lookup_attempts >= 3) await this.review(claim, merchant, 'provider-lookup-exhausted');
      return false;
    }
    if (claim.operation === 'CREATE_LINK' || claim.operation === 'LOOKUP_LINK') {
      // A successful GET is authoritative enough to classify a lost CREATE
      // response. The local link id is empty in this branch by definition.
      const matches = creationMatches(claim, merchant, fact);
      if (claim.operation === 'LOOKUP_LINK' && matches && fact.status === 'PENDING' && claim.provider_link_id) {
        const reconciled = await this.reconcilePendingLink(claim, merchant);
        if (reconciled) return false;
      }
      const reason = !matches ? 'provider-ownership-unproven'
        : fact.status === 'PAID' ? 'webhook-required'
        : fact.status === 'PENDING' ? 'payment-instructions-unavailable'
        : 'provider-outcome-unverified';
      await this.review(claim, merchant, reason, matches ? fact.linkId : null);
      return false;
    }
    if (!cancellationMatches(claim, merchant, fact) ||
        !['CANCELED', 'EXPIRED'].includes(fact.status)) {
      if (claim.lookup_attempts >= 3) await this.review(claim, merchant, 'provider-outcome-unverified');
      return false;
    }
    return this.writer.transaction(async (db) => {
      await requirePaymentOwnership(db, merchant);
      const confirmed = await this.recordCancellation(db, claim, merchant, claim.lookup_attempts);
      if (confirmed) await this.markDispatch(db, claim, 'COMPLETED');
      return confirmed;
    });
  }

  private reconcilePendingLink(claim: LookupClaim, merchant: string) {
    return this.writer.transaction(async (db) => {
      await requirePaymentOwnership(db, merchant);
      const row = (await db.query(
        `SELECT 1 FROM api_v2_payments p
         JOIN api_v2_payment_instructions i ON i.payment_id=p.id
         JOIN api_v2_payment_dispatches d ON d.payment_id=p.id AND d.operation=$6
         WHERE p.id=$1 AND p.merchant_fingerprint=$2 AND p.status='PENDING'
           AND p.provider_link_id=$3 AND p.cancellation_state='NONE' AND NOT p.needs_review
           AND d.dispatch_token=$4 AND d.lookup_attempts=$5 AND d.state='REQUESTED'
           AND p.expires_at>clock_timestamp()`,
        [claim.id, merchant, claim.provider_link_id, claim.dispatch_token, claim.lookup_attempts, claim.operation],
      )).rows[0];
      if (!row) return false;
      await this.markDispatch(db, claim, 'COMPLETED');
      await paymentAudit(db, claim.id, 'API_V2_PAYMENT_LINK_RECONCILED');
      return true;
    });
  }

  private async recordCancellation(db: ReadExecutor, claim: Claim, merchant: string, lookupAttempt = 0) {
    const updated = await db.query<{ checkout_intent_id: string }>(
      `UPDATE api_v2_payments p SET cancellation_state='CONFIRMED',updated_at=now()
       WHERE p.id=$1 AND p.provider_link_id=$3 AND p.merchant_fingerprint=$4
         AND p.cancellation_state='REQUESTED' AND p.status IN ('PENDING','PAYMENT_REVIEW')
         AND p.receipt_hash IS NULL AND EXISTS(SELECT 1 FROM api_v2_payment_dispatches d
           WHERE d.payment_id=p.id AND d.dispatch_token=$2 AND d.operation='CANCEL_LINK'
             AND d.state<>'COMPLETED' AND d.lookup_attempts=$5)
         AND NOT EXISTS(SELECT 1 FROM api_v2_payment_inbox e
           WHERE e.order_code=p.order_code AND e.remote_status='PAID')
       RETURNING p.checkout_intent_id`,
      [claim.id, claim.dispatch_token, claim.provider_link_id, merchant, lookupAttempt],
    );
    const payment = updated.rows[0];
    if (!payment) return false;
    await db.query(
      `UPDATE api_v2_checkout_stock_reservations SET released_at=clock_timestamp()
       WHERE intent_id=$1 AND released_at IS NULL`, [payment.checkout_intent_id],
    );
    await paymentAudit(db, claim.id, 'API_V2_PAYMENT_CANCEL_CONFIRMED');
    return true;
  }

  private review(claim: Claim, merchant: string, reason: string, recoveredLinkId: string | null = null) {
    return this.writer.transaction(async (db) => {
      await requirePaymentOwnership(db, merchant);
      if (claim.operation === 'CANCEL_LINK') {
        // A lost cancel response does not invalidate a signed payment on the existing link.
        const pending = await db.query(
          `SELECT 1 FROM api_v2_payments p WHERE p.id=$1 AND p.merchant_fingerprint=$2
           AND p.status='PENDING' AND p.cancellation_state='REQUESTED' FOR UPDATE`,
          [claim.id, merchant],
        );
        if (pending.rows.length) {
          await paymentOutbox(db, claim.id, 'RECONCILE_REQUIRED', reason);
          await paymentAudit(db, claim.id, 'API_V2_PAYMENT_CANCEL_REVIEW');
        }
        await this.markDispatch(db, claim, 'REVIEW', reason);
        return;
      }
      // Publish the definitive provider rejection on the dispatch row first.
      // The discount trigger uses that durable fact to release the reservation
      // in the same transaction while keeping ambiguous outcomes reserved.
      if (reason === 'create-rejected') await this.markDispatch(db, claim, 'REVIEW', reason);
      if (recoveredLinkId) {
        await db.query(
          `UPDATE api_v2_payments SET provider_link_id=$3,updated_at=now()
           WHERE id=$1 AND merchant_fingerprint=$2 AND provider_link_id IS NULL
             AND status IN ('RESERVED','PENDING')`,
          [claim.id, merchant, recoveredLinkId],
        );
      }
      const updated = await db.query(
        `UPDATE api_v2_payments p SET status='PAYMENT_REVIEW',needs_review=true,updated_at=now()
         WHERE p.id=$1 AND p.merchant_fingerprint=$2 AND p.status IN ('RESERVED','PENDING')
           AND p.cancellation_state<>'CONFIRMED' RETURNING p.id`,
        [claim.id, merchant],
      );
      if (updated.rows.length) {
        await paymentOutbox(db, claim.id, 'RECONCILE_REQUIRED', reason);
        await paymentAudit(db, claim.id, 'API_V2_PAYMENT_PROVIDER_REVIEW');
      }
      if (reason !== 'create-rejected') await this.markDispatch(db, claim, 'REVIEW', reason);
    });
  }

  private markDispatch(db: ReadExecutor, claim: Claim, state: 'COMPLETED' | 'REVIEW', lastError: string | null = null) {
    return db.query(
        `UPDATE api_v2_payment_dispatches SET state=$3,completed_at=CASE WHEN $3='COMPLETED' THEN clock_timestamp() ELSE completed_at END,last_error=$4
         WHERE payment_id=$1 AND dispatch_token=$2 AND state<>'COMPLETED'`,
        [claim.id, claim.dispatch_token, state, lastError],
    );
  }
}

function creationMatches(claim: Claim, merchant: string, fact: PayosFact) {
  return fact.signedMerchantFingerprint === merchant &&
    fact.orderCode === Number(claim.order_code) &&
    fact.currency === 'VND' &&
    fact.linkAmount === Number(claim.amount_vnd) &&
    (!claim.provider_link_id || fact.linkId === claim.provider_link_id);
}

function cancellationMatches(claim: Claim, merchant: string, fact: PayosFact) {
  return fact.signedMerchantFingerprint === merchant && fact.orderCode === Number(claim.order_code)
    && claim.provider_link_id === fact.linkId && fact.currency === 'VND'
    && fact.linkAmount === Number(claim.amount_vnd) && fact.amount === 0 && fact.transactionCount === 0;
}
