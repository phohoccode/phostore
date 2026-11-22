import { randomUUID } from 'node:crypto';
import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type BeforeApplicationShutdown,
} from '@nestjs/common';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { DatabaseService } from '../../common/database/database.service.js';
import { WorkerWriteDatabaseService } from '../../common/database/worker-write-database.service.js';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import { PaymentMaintenanceService } from '../payments/payment-maintenance.service.js';
import { PaymentInboxService } from '../payments/payment-inbox.service.js';
import { FulfillmentDispatchService } from '../fulfillment/fulfillment-dispatch.service.js';
import { FulfillmentInboxService } from '../fulfillment/fulfillment-inbox.service.js';
import { FulfillmentV2Service } from '../fulfillment/fulfillment.service.js';
import { CatalogSchedulerService } from './catalog-scheduler.service.js';
import { CatalogSyncService } from '../catalog/catalog-sync.service.js';
import { RecoveryNotificationService } from './recovery-notification.service.js';
import { TelegramDeliveryService } from '../fulfillment/telegram-delivery.service.js';
import { HistoricalRecoveryService } from './historical-recovery.service.js';
import { WebsiteDeliveryService } from '../fulfillment/website-delivery.service.js';
import { HistoricalDeliveryService } from '../fulfillment/historical-delivery.service.js';

export const workerBackoffMs = (attempt: number) =>
  Math.min(15 * 60_000, 1000 * 2 ** Math.max(0, Math.min(10, attempt - 1)));

type Lease = { fencing_token: string; lease_until: Date };
type ClaimedJob = {
  id: string;
  kind: 'RECONCILIATION' | 'MAINTENANCE';
  attempts: number;
  max_attempts: number;
  payload: Record<string, unknown>;
  fencing_token: string;
};

@Injectable()
export class OperationalWorkerService implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private timer: NodeJS.Timeout | undefined;
  private active: Promise<{ enabled: boolean; claimed: number }> | undefined;
  private fencingToken: string | undefined;
  private closing = false;
  private readonly startedAt = new Date();

  constructor(
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(DatabaseService) private readonly reader: DatabaseService,
    @Inject(WorkerWriteDatabaseService) private readonly writer: WorkerWriteDatabaseService,
    @Inject(PaymentMaintenanceService)
    private readonly paymentMaintenance: PaymentMaintenanceService,
    @Inject(PaymentInboxService) private readonly paymentInbox: PaymentInboxService,
    @Inject(FulfillmentDispatchService)
    private readonly fulfillmentDispatch: FulfillmentDispatchService,
    @Inject(FulfillmentInboxService) private readonly fulfillmentInbox: FulfillmentInboxService,
    @Inject(FulfillmentV2Service) private readonly fulfillment: FulfillmentV2Service,
    @Inject(CatalogSchedulerService) private readonly catalogScheduler: CatalogSchedulerService,
    @Inject(CatalogSyncService) private readonly catalogSync: CatalogSyncService,
    @Inject(RecoveryNotificationService) private readonly recoveryNotifications: RecoveryNotificationService,
    @Inject(TelegramDeliveryService) private readonly telegramDelivery: TelegramDeliveryService,
    @Inject(HistoricalRecoveryService) private readonly historicalRecovery: HistoricalRecoveryService,
    @Inject(WebsiteDeliveryService) private readonly websiteDelivery: WebsiteDeliveryService,
    @Inject(HistoricalDeliveryService) private readonly historicalDelivery: HistoricalDeliveryService,
  ) {}

  onApplicationBootstrap() {
    if (!this.config.API_V2_WORKER_ENABLED || this.config.API_V2_WORKER_OWNER !== 'V2') return;
    void this.tick().catch(() => undefined);
    this.timer = setInterval(
      () => void this.tick().catch(() => undefined),
      this.config.API_V2_WORKER_POLL_INTERVAL_MS,
    );
    this.timer.unref();
  }

  async beforeApplicationShutdown() {
    this.closing = true;
    if (this.timer) clearInterval(this.timer);
    await this.active?.catch(() => undefined);
    if (this.fencingToken) await this.releaseLease(this.fencingToken).catch(() => undefined);
  }

  tick() {
    if (
      this.closing ||
      !this.config.API_V2_WORKER_ENABLED ||
      this.config.API_V2_WORKER_OWNER !== 'V2'
    )
      return Promise.resolve({ enabled: false, claimed: 0 });
    this.active ??= this.runTick().finally(() => {
      this.active = undefined;
    });
    return this.active;
  }

  private async runTick() {
    const lease = await this.acquireLease();
    if (!lease) return { enabled: true, claimed: 0 };
    this.fencingToken = lease.fencing_token;
    let pendingHeartbeat: Promise<void> | undefined;
    const heartbeat = setInterval(
      () => {
        pendingHeartbeat ??= this.renewLease(lease.fencing_token)
          .catch(() => undefined)
          .finally(() => {
            pendingHeartbeat = undefined;
          });
      },
      (this.config.API_V2_WORKER_LEASE_SECONDS * 1000) / 3,
    );
    heartbeat.unref();
    try {
      await this.requeueExpired(lease.fencing_token);
      await this.scheduleMaintenance(lease.fencing_token);
      await this.scheduleCapturedPayments(lease.fencing_token);
      await this.scheduleReconciliation(lease.fencing_token);
      const jobs = await this.claim(lease);
      for (const job of jobs) {
        await this.writer.transaction((db) => this.assertLease(db, lease.fencing_token));
        await this.process(job, lease.fencing_token).catch((error) =>
          this.fail(
            job,
            lease.fencing_token,
            error instanceof Error ? error.name : 'WORKER_JOB_FAILED',
          ).catch(() => undefined),
        );
      }
      await this.telegramDelivery.tick((db) => this.assertLease(db, lease.fencing_token));
      await this.websiteDelivery.tick((db) => this.assertLease(db, lease.fencing_token));
      await this.historicalDelivery.tick((db) => this.assertLease(db, lease.fencing_token));
      return { enabled: true, claimed: jobs.length };
    } finally {
      clearInterval(heartbeat);
      await pendingHeartbeat;
    }
  }

  private acquireLease(): Promise<Lease | null> {
    return this.writer.transaction(async (db) => {
      const row = (
        await db.query<{ owner: string; fencing_token: string | null; active: boolean | null }>(
          `SELECT owner,fencing_token,lease_until>clock_timestamp() AS active
           FROM api_v2_worker_leases WHERE singleton FOR UPDATE`,
        )
      ).rows[0];
      if (!row || row.owner !== 'V2') return null;
      if (row.active && row.fencing_token !== this.fencingToken) return null;
      const token = row.active && row.fencing_token ? row.fencing_token : randomUUID();
      const renewed = (
        await db.query<Lease>(
          `UPDATE api_v2_worker_leases
           SET owner='V2',worker_id=$1,fencing_token=$2,lease_until=now()+($3::int * interval '1 second'),
               heartbeat_at=now(),updated_at=now()
           WHERE singleton AND owner='V2'
           RETURNING fencing_token,lease_until`,
          [this.config.API_V2_WORKER_ID, token, this.config.API_V2_WORKER_LEASE_SECONDS],
        )
      ).rows[0];
      return renewed ?? null;
    });
  }

  private renewLease(fencingToken: string) {
    return this.writer.transaction(async (db) => {
      const row = (
        await db.query<Lease>(
          `UPDATE api_v2_worker_leases
         SET lease_until=clock_timestamp()+($3::int * interval '1 second'),
             heartbeat_at=clock_timestamp(),updated_at=clock_timestamp()
         WHERE singleton AND owner='V2' AND worker_id=$1 AND fencing_token=$2
           AND lease_until>clock_timestamp()
         RETURNING lease_until,fencing_token`,
          [this.config.API_V2_WORKER_ID, fencingToken, this.config.API_V2_WORKER_LEASE_SECONDS],
        )
      ).rows[0];
      if (!row) return;
      await db.query(
        `UPDATE api_v2_worker_jobs SET lease_until=$2 WHERE status='RUNNING' AND fencing_token=$1
         AND lease_until>clock_timestamp()`,
        [fencingToken, row.lease_until],
      );
    });
  }

  private requeueExpired(fencingToken: string) {
    return this.writer.transaction(async (db) => {
      await this.assertLease(db, fencingToken);
      const expired = (
        await db.query<{
          id: string;
          kind: string;
          payload: Record<string, unknown>;
          attempts: number;
          max_attempts: number;
        }>(
          `SELECT id,kind,payload,attempts,max_attempts FROM api_v2_worker_jobs
           WHERE status='RUNNING' AND lease_until<now() LIMIT 50 FOR UPDATE SKIP LOCKED`,
        )
      ).rows;
      for (const job of expired) {
        if (job.attempts >= job.max_attempts) {
          await db.query(
            `UPDATE api_v2_worker_jobs SET status='DEAD',lease_owner=NULL,fencing_token=NULL,lease_until=NULL,
             last_error='LEASE_EXPIRED_MAX_ATTEMPTS',updated_at=now() WHERE id=$1 AND status='RUNNING'`,
            [job.id],
          );
          await db.query(
            `INSERT INTO api_v2_worker_dead_letters(job_id,kind,payload,reason,attempts)
             VALUES($1,$2,$3,'LEASE_EXPIRED_MAX_ATTEMPTS',$4) ON CONFLICT(job_id) DO NOTHING`,
            [job.id, job.kind, JSON.stringify(job.payload), job.attempts],
          );
        } else {
          await db.query(
            `UPDATE api_v2_worker_jobs SET status='RETRY',lease_owner=NULL,fencing_token=NULL,lease_until=NULL,
             available_at=now()+($2::int * interval '1 millisecond'),last_error='LEASE_EXPIRED',updated_at=now()
             WHERE id=$1 AND status='RUNNING'`,
            [job.id, workerBackoffMs(job.attempts)],
          );
        }
      }
    });
  }

  private claim(lease: Lease): Promise<ClaimedJob[]> {
    return this.writer.transaction(async (db) => {
      await this.assertLease(db, lease.fencing_token);
      const rows = (
        await db.query<ClaimedJob>(
          `WITH picked AS (
             SELECT id FROM api_v2_worker_jobs
             WHERE status IN ('QUEUED','RETRY') AND available_at<=now()
             ORDER BY available_at,created_at,id LIMIT 20 FOR UPDATE SKIP LOCKED
           )
           UPDATE api_v2_worker_jobs j
           SET status='RUNNING',attempts=j.attempts+1,lease_owner=$1,fencing_token=$2,
               lease_until=now()+($3::int * interval '1 second'),updated_at=now()
           FROM picked WHERE j.id=picked.id
           RETURNING j.id,j.kind,j.attempts,j.max_attempts,j.payload,j.fencing_token`,
          [
            this.config.API_V2_WORKER_ID,
            lease.fencing_token,
            this.config.API_V2_WORKER_LEASE_SECONDS,
          ],
        )
      ).rows;
      return rows;
    });
  }

  private scheduleMaintenance(fencingToken: string) {
    return this.writer.transaction(async (db) => {
      await this.assertLease(db, fencingToken);
      const bucket = Math.floor(Date.now() / 60_000);
      await db.query(
        `INSERT INTO api_v2_worker_jobs(kind,dedupe_key,max_attempts,payload)
         VALUES('MAINTENANCE',$1,$2,'{}'::jsonb) ON CONFLICT(dedupe_key) DO NOTHING`,
        [`maintenance:${bucket}`, this.config.API_V2_WORKER_MAX_ATTEMPTS],
      );
      if (this.catalogSync.balanceAvailable)
        await db.query(
          `INSERT INTO api_v2_worker_jobs(kind,dedupe_key,max_attempts,payload)
           VALUES('MAINTENANCE',$1,1,'{"operation":"SUPPLIER_BALANCES"}'::jsonb)
           ON CONFLICT(dedupe_key) DO NOTHING`,
          [`supplier-balances:${bucket}`],
        );
      if (this.config.API_V2_TELEGRAM_RECOVERY_ENABLED)
        await db.query(
          `INSERT INTO api_v2_worker_jobs(kind,dedupe_key,max_attempts,payload)
           VALUES('MAINTENANCE',$1,$2,'{"operation":"RECOVERY_NOTIFICATIONS"}'::jsonb)
           ON CONFLICT(dedupe_key) DO NOTHING`,
          [`recovery-notifications:${bucket}`, this.config.API_V2_WORKER_MAX_ATTEMPTS],
        );
    });
  }

  private async assertLease(db: ReadExecutor, fencingToken: string) {
    const row = (
      await db.query(
        `SELECT 1 FROM api_v2_worker_leases
         WHERE singleton AND owner='V2' AND worker_id=$1 AND fencing_token=$2 AND lease_until>clock_timestamp()
         FOR SHARE`,
        [this.config.API_V2_WORKER_ID, fencingToken],
      )
    ).rows[0];
    if (!row) throw new Error('WORKER_FENCE_LOST');
  }

  private async scheduleCapturedPayments(fencingToken: string) {
    if (!this.config.API_V2_PAYMENT_ENABLED || !this.config.API_V2_FULFILLMENT_ENABLED ||
        (!this.config.API_V2_FULFILLMENT_SANDBOX_ENABLED && !this.config.API_V2_FULFILLMENT_LIVE_ENABLED)) return;
    await this.writer.transaction(async (db) => {
      await this.assertLease(db, fencingToken);
      await db.query(
        `INSERT INTO api_v2_worker_jobs(kind,dedupe_key,max_attempts,payload)
         SELECT 'MAINTENANCE','purchase-reservation:'||p.id,$1,
                jsonb_build_object('operation','RESERVE_CAPTURED_PURCHASE',
                                   'paymentId',p.id,'customerId',p.customer_id)
         FROM api_v2_payment_outbox o JOIN api_v2_payments p ON p.id=o.payment_id
         WHERE o.kind='PAYMENT_CONFIRMED' AND p.status='PAID' AND NOT p.needs_review AND p.mode=$2
           AND EXISTS(SELECT 1 FROM api_v2_fulfillment_runtime_control
                      WHERE singleton AND owner='API_V2' AND enabled AND approval_reference IS NOT NULL)
           AND NOT EXISTS(SELECT 1 FROM api_v2_supplier_purchases s WHERE s.payment_id=p.id)
           AND NOT EXISTS(SELECT 1 FROM api_v2_refund_requests r WHERE r.payment_id=p.id
             AND r.status IN ('PENDING_CONFIRMATION','REFUNDED'))
           AND NOT EXISTS(SELECT 1 FROM api_v2_worker_jobs j
                          WHERE j.dedupe_key='purchase-reservation:'||p.id)
         ORDER BY o.created_at,o.id LIMIT 20
         ON CONFLICT(dedupe_key) DO NOTHING`,
        [this.config.API_V2_WORKER_MAX_ATTEMPTS, this.config.API_V2_FULFILLMENT_LIVE_ENABLED ? 'LIVE' : 'TEST'],
      );
    });
  }

  private process(job: ClaimedJob, fencingToken: string) {
    if (job.kind === 'MAINTENANCE' && job.payload.operation === 'SUPPLIER_BALANCES')
      return this.catalogSync.refreshScheduledBalances().then((results) => {
        const success = results.some((result) => result.status === 'SUCCEEDED');
        return this.writer.transaction((db) =>
          this.finish(db, job, fencingToken, success ? 'SUCCEEDED' : 'REQUIRES_OWNER',
            success ? null : 'SUPPLIER_BALANCE_REFRESH_FAILED'),
        );
      });
    if (job.kind === 'MAINTENANCE' && job.payload.operation === 'RECOVERY_NOTIFICATIONS')
      return this.recoveryNotifications.tick((db) => this.assertLease(db, fencingToken))
        .then(() => this.historicalRecovery.tick((db) => this.assertLease(db, fencingToken)))
        .then(() =>
          this.writer.transaction((db) => this.finish(db, job, fencingToken, 'SUCCEEDED', null)),
        );
    if (job.kind === 'MAINTENANCE' && job.payload.operation === 'RESERVE_CAPTURED_PURCHASE') {
      if (!this.config.API_V2_FULFILLMENT_SANDBOX_ENABLED && !this.config.API_V2_FULFILLMENT_LIVE_ENABLED)
        return this.writer.transaction((db) =>
          this.finish(db, job, fencingToken, 'REQUIRES_OWNER', 'SUPPLIER_DISPATCH_DISABLED'),
        );
      const paymentId = String(job.payload.paymentId ?? '');
      const customerId = String(job.payload.customerId ?? '');
      return this.fulfillment.reserveCaptured(paymentId, customerId).then(() =>
        this.writer.transaction((db) => this.finish(db, job, fencingToken, 'SUCCEEDED', null)),
      );
    }
    if (job.kind === 'MAINTENANCE')
      if (job.payload.operation === 'CATALOG_SYNC')
        return this.catalogSync
          .run()
          .then((result) =>
            this.writer.transaction((db) =>
              this.finish(
                db,
                job,
                fencingToken,
                result.status,
                result.status === 'SUCCEEDED' ? null : result.errorCode,
              ),
            ),
          );
    if (job.kind === 'MAINTENANCE')
      return this.catalogScheduler
        .schedule()
        .catch(() => ({ enabled: true, enqueued: false, reason: 'SCHEDULER_UNAVAILABLE' }))
        .then(() => this.paymentMaintenance.run((db) => this.assertLease(db, fencingToken)).catch(() => ({ expired: 0 })))
        .then(() => this.fulfillmentDispatch.dispatch((db) => this.assertLease(db, fencingToken)))
        .then(() =>
          this.writer.transaction((db) => this.finish(db, job, fencingToken, 'SUCCEEDED', null)),
        );
    if (job.kind === 'RECONCILIATION') return this.processReconciliation(job, fencingToken);
    return this.writer.transaction((db) => this.finish(db, job, fencingToken, 'SUCCEEDED', null));
  }

  private scheduleReconciliation(fencingToken: string) {
    if (!this.config.API_V2_PAYMENT_ENABLED && !this.config.API_V2_FULFILLMENT_ENABLED)
      return;
    return this.writer.transaction(async (db) => {
      await this.assertLease(db, fencingToken);
      if (this.config.API_V2_PAYMENT_ENABLED)
        await this.queueReconciliationOutbox(db, 'PAYMENT');
      if (this.config.API_V2_FULFILLMENT_ENABLED)
        await this.queueReconciliationOutbox(db, 'PURCHASE');
    });
  }

  private queueReconciliationOutbox(db: ReadExecutor, type: 'PAYMENT' | 'PURCHASE') {
    const table = type === 'PAYMENT' ? 'api_v2_payment_outbox' : 'api_v2_fulfillment_outbox';
    const column = type === 'PAYMENT' ? 'payment_id' : 'purchase_id';
    return db.query(
      `WITH candidates AS (
         SELECT DISTINCT ON (o.${column}) o.id,o.${column} AS aggregate_id,o.created_at
         FROM ${table} o
         WHERE o.kind='RECONCILE_REQUIRED'
           AND NOT EXISTS(SELECT 1 FROM api_v2_worker_jobs j WHERE j.dedupe_key='reconciliation-outbox:'||o.id)
           AND NOT EXISTS(
             SELECT 1 FROM api_v2_worker_reconciliation r JOIN api_v2_worker_jobs j
               ON j.payload->>'reconciliationId'=r.id::text AND j.kind='RECONCILIATION'
             WHERE r.aggregate_type=$1 AND r.aggregate_id=o.${column}
               AND j.status IN ('QUEUED','RUNNING','RETRY')
           )
         ORDER BY o.${column},o.created_at,o.id
       ), batch AS (
         SELECT id,aggregate_id FROM candidates ORDER BY created_at,id LIMIT 20
       ), opened AS (
         INSERT INTO api_v2_worker_reconciliation(aggregate_type,aggregate_id,reason)
         SELECT $1,aggregate_id,'EVIDENCE_REQUIRES_RECONCILIATION' FROM batch
         ON CONFLICT(aggregate_type,aggregate_id) DO UPDATE SET
           state='OPEN',next_attempt_at=now(),last_error=NULL,updated_at=now()
         RETURNING id,aggregate_id
       )
       INSERT INTO api_v2_worker_jobs(kind,dedupe_key,max_attempts,payload)
       SELECT 'RECONCILIATION','reconciliation-outbox:'||c.id,$2,
              jsonb_build_object('reconciliationId',r.id)
       FROM batch c JOIN opened r USING(aggregate_id)
       ON CONFLICT(dedupe_key) DO NOTHING`,
      [type, this.config.API_V2_WORKER_MAX_ATTEMPTS],
    );
  }

  private async processReconciliation(job: ClaimedJob, fencingToken: string) {
    const reconciliationId = String(job.payload.reconciliationId ?? '');
    const row = await this.writer.transaction(async (db) => {
      await this.assertLease(db, fencingToken);
      const value = (
        await db.query<{
          aggregate_type: 'PAYMENT' | 'PURCHASE' | 'DELIVERY';
          aggregate_id: string;
        }>(
          `SELECT aggregate_type,aggregate_id FROM api_v2_worker_reconciliation WHERE id=$1::uuid FOR UPDATE`,
          [reconciliationId],
        )
      ).rows[0];
      if (!value) return null;
      await db.query(
        `UPDATE api_v2_worker_reconciliation SET state='IN_PROGRESS',attempt_count=attempt_count+1,updated_at=now() WHERE id=$1::uuid`,
        [reconciliationId],
      );
      return value;
    });
    if (!row)
      return this.writer.transaction((db) =>
        this.finish(db, job, fencingToken, 'REQUIRES_OWNER', 'RECONCILIATION_NOT_FOUND'),
      );
    try {
      const result =
        row.aggregate_type === 'PAYMENT'
          ? await this.paymentInbox.reconcileSystem(row.aggregate_id)
          : row.aggregate_type === 'PURCHASE'
            ? await this.fulfillmentInbox.reconcileSystem(row.aggregate_id)
            : { resolved: false, reason: 'DELIVERY_EVIDENCE_UNAVAILABLE' };
      return this.writer.transaction(async (db) => {
        const reason = result.resolved ? null : result.reason;
        await this.finish(
          db,
          job,
          fencingToken,
          result.resolved ? 'SUCCEEDED' : 'REQUIRES_OWNER',
          reason,
        );
        await db.query(
          `UPDATE api_v2_worker_reconciliation SET state=$2,last_error=$3,updated_at=now() WHERE id=$1::uuid`,
          [reconciliationId, result.resolved ? 'RESOLVED' : 'BLOCKED', reason],
        );
      });
    } catch (error) {
      await this.writer
        .transaction(async (db) => {
          await this.assertLease(db, fencingToken);
          await db.query(
            `UPDATE api_v2_worker_reconciliation SET state='OPEN',last_error='RECONCILIATION_FAILED',updated_at=now()
           WHERE id=$1::uuid AND state='IN_PROGRESS'`,
            [reconciliationId],
          );
        })
        .catch(() => undefined);
      throw error;
    }
  }

  private fail(job: ClaimedJob, fencingToken: string, reason: string) {
    return this.writer.transaction(async (db) => {
      await this.assertLease(db, fencingToken);
      const dead = job.attempts >= job.max_attempts;
      const changed = await db.query(
        `UPDATE api_v2_worker_jobs
         SET status=$2,lease_owner=NULL,fencing_token=NULL,lease_until=NULL,
             available_at=CASE WHEN $2='RETRY' THEN now()+($3::int * interval '1 millisecond') ELSE available_at END,
             last_error=$4,updated_at=now()
         WHERE id=$1 AND status='RUNNING' AND lease_owner=$5 AND fencing_token=$6 AND lease_until>clock_timestamp()
         RETURNING id`,
        [
          job.id,
          dead ? 'DEAD' : 'RETRY',
          workerBackoffMs(job.attempts),
          reason.slice(0, 160),
          this.config.API_V2_WORKER_ID,
          fencingToken,
        ],
      );
      if (dead && changed.rows.length)
        await db.query(
          `INSERT INTO api_v2_worker_dead_letters(job_id,kind,payload,reason,attempts)
           VALUES($1,$2,$3,$4,$5) ON CONFLICT(job_id) DO NOTHING`,
          [job.id, job.kind, JSON.stringify(job.payload), reason.slice(0, 160), job.attempts],
        );
    });
  }

  enqueueReconciliation(
    aggregateType: 'PAYMENT' | 'PURCHASE' | 'DELIVERY',
    aggregateId: string,
    reason: string,
  ) {
    if (!this.config.API_V2_WORKER_ENABLED || this.config.API_V2_WORKER_OWNER !== 'V2')
      return Promise.resolve({ accepted: false, state: 'REQUIRES_OWNER' as const });
    return this.writer.transaction(async (db) => {
      const reconciliation = (
        await db.query<{ id: string }>(
          `INSERT INTO api_v2_worker_reconciliation(aggregate_type,aggregate_id,reason)
           VALUES($1,$2,$3)
           ON CONFLICT(aggregate_type,aggregate_id) DO UPDATE SET state='OPEN',reason=EXCLUDED.reason,
             next_attempt_at=now(),updated_at=now()
           RETURNING id`,
          [aggregateType, aggregateId, reason.slice(0, 300)],
        )
      ).rows[0]!;
      await db.query(
        `INSERT INTO api_v2_worker_jobs(kind,dedupe_key,max_attempts,payload)
         VALUES('RECONCILIATION',$1,$2,$3::jsonb) ON CONFLICT(dedupe_key) DO NOTHING`,
        [
          `reconciliation:${aggregateType}:${aggregateId}`,
          this.config.API_V2_WORKER_MAX_ATTEMPTS,
          JSON.stringify({ reconciliationId: reconciliation.id }),
        ],
      );
      return { accepted: true, state: 'OPEN' as const, reconciliationId: reconciliation.id };
    });
  }

  private async finish(
    db: ReadExecutor,
    job: ClaimedJob,
    fencingToken: string,
    status: 'SUCCEEDED' | 'REQUIRES_OWNER',
    error: string | null,
  ) {
    await this.assertLease(db, fencingToken);
    const changed = await db.query(
      `UPDATE api_v2_worker_jobs SET status=$2,lease_owner=NULL,fencing_token=NULL,lease_until=NULL,
       last_error=$3,updated_at=now()
       WHERE id=$1 AND status='RUNNING' AND lease_owner=$4 AND fencing_token=$5 AND lease_until>clock_timestamp()
       RETURNING id`,
      [job.id, status, error, this.config.API_V2_WORKER_ID, fencingToken],
    );
    if (!changed.rows.length) throw new Error('WORKER_JOB_FENCE_LOST');
  }

  private releaseLease(fencingToken: string) {
    return this.writer.transaction((db) =>
      db.query(
        `UPDATE api_v2_worker_leases SET worker_id=NULL,fencing_token=NULL,lease_until=NULL,
         heartbeat_at=NULL,updated_at=now() WHERE singleton AND owner='V2' AND worker_id=$1 AND fencing_token=$2`,
        [this.config.API_V2_WORKER_ID, fencingToken],
      ),
    );
  }

  async metrics(subject: string) {
    const base = {
      enabled: this.config.API_V2_WORKER_ENABLED,
      owner: this.config.API_V2_WORKER_OWNER,
      workerId: this.config.API_V2_WORKER_ID,
      startedAt: this.startedAt.toISOString(),
    };
    if (!this.config.API_V2_WORKER_ENABLED)
      return this.reader.read(async (db) => {
        await requireMembership(db, subject);
        return {
          ...base,
          lease: { held: false, leaseUntil: null },
          queue: { queued: 0, running: 0, retry: 0, succeeded: 0, dead: 0, requiresOwner: 0 },
          reconciliation: { open: 0, inProgress: 0, blocked: 0, resolved: 0 },
        };
      });
    return this.reader.read(async (db) => {
      await requireMembership(db, subject);
      const lease = (
        await db.query<{ worker_id: string | null; lease_until: Date | null }>(
          'SELECT worker_id,lease_until FROM api_v2_worker_leases WHERE singleton',
        )
      ).rows[0];
      const queue = (
        await db.query<{ status: string; count: string }>(
          'SELECT status,count(*)::text FROM api_v2_worker_jobs GROUP BY status',
        )
      ).rows;
      const recoveryNotifications = this.config.API_V2_TELEGRAM_RECOVERY_ENABLED
        ? (await db.query<{ state: string; count: string }>(
            'SELECT state,count(*)::text FROM api_v2_recovery_notifications GROUP BY state',
          )).rows
        : undefined;
      const reconciliation = (
        await db.query<{ state: string; count: string }>(
          'SELECT state,count(*)::text FROM api_v2_worker_reconciliation GROUP BY state',
        )
      ).rows;
      const count = (rows: { status?: string; state?: string; count: string }[], key: string) =>
        Number(rows.find((row) => (row.status ?? row.state) === key)?.count ?? 0);
      return {
        ...base,
        lease: {
          held:
            lease?.worker_id === this.config.API_V2_WORKER_ID &&
            !!lease.lease_until &&
            lease.lease_until > new Date(),
          leaseUntil: lease?.lease_until?.toISOString() ?? null,
        },
        queue: {
          queued: count(queue, 'QUEUED'),
          running: count(queue, 'RUNNING'),
          retry: count(queue, 'RETRY'),
          succeeded: count(queue, 'SUCCEEDED'),
          dead: count(queue, 'DEAD'),
          requiresOwner: count(queue, 'REQUIRES_OWNER'),
        },
        reconciliation: {
          open: count(reconciliation, 'OPEN'),
          inProgress: count(reconciliation, 'IN_PROGRESS'),
          blocked: count(reconciliation, 'BLOCKED'),
          resolved: count(reconciliation, 'RESOLVED'),
        },
        ...(recoveryNotifications ? {
          recoveryNotifications: {
            queued: count(recoveryNotifications, 'QUEUED'),
            sending: count(recoveryNotifications, 'SENDING'),
            sent: count(recoveryNotifications, 'SENT'),
            failed: count(recoveryNotifications, 'FAILED'),
            unknown: count(recoveryNotifications, 'UNKNOWN'),
          },
        } : {}),
      };
    });
  }
}
