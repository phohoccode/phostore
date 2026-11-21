import { randomUUID } from 'node:crypto';
import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { DatabaseService } from '../../common/database/database.service.js';
import { WorkerWriteDatabaseService } from '../../common/database/worker-write-database.service.js';
import type { ReadExecutor } from '../../common/database/database.service.js';
import { requireMembership } from '../../common/auth/admin-auth.js';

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
export class OperationalWorkerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private timer: NodeJS.Timeout | undefined;
  private closing = false;
  private readonly startedAt = new Date();

  constructor(
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(DatabaseService) private readonly reader: DatabaseService,
    @Inject(WorkerWriteDatabaseService) private readonly writer: WorkerWriteDatabaseService,
  ) {}

  async onApplicationBootstrap() {
    if (!this.config.API_V2_WORKER_ENABLED || this.config.API_V2_WORKER_OWNER !== 'V2') return;
    await this.tick().catch(() => undefined);
    this.timer = setInterval(
      () => void this.tick().catch(() => undefined),
      this.config.API_V2_WORKER_POLL_INTERVAL_MS,
    );
    this.timer.unref();
  }

  async onApplicationShutdown() {
    this.closing = true;
    if (this.timer) clearInterval(this.timer);
    if (this.config.API_V2_WORKER_ENABLED && this.config.API_V2_WORKER_OWNER === 'V2')
      await this.releaseLease().catch(() => undefined);
  }

  async tick() {
    if (
      this.closing ||
      !this.config.API_V2_WORKER_ENABLED ||
      this.config.API_V2_WORKER_OWNER !== 'V2'
    )
      return { enabled: false, claimed: 0 };
    const lease = await this.acquireLease();
    if (!lease) return { enabled: true, claimed: 0 };
    await this.requeueExpired(lease.fencing_token);
    await this.scheduleMaintenance(lease.fencing_token);
    const jobs = await this.claim(lease);
    for (const job of jobs)
      await this.process(job, lease.fencing_token).catch((error) =>
        this.fail(
          job,
          lease.fencing_token,
          error instanceof Error ? error.name : 'WORKER_JOB_FAILED',
        ).catch(() => undefined),
      );
    return { enabled: true, claimed: jobs.length };
  }

  private acquireLease(): Promise<Lease | null> {
    return this.writer.transaction(async (db) => {
      const row = (
        await db.query<{ owner: string; worker_id: string | null; lease_until: Date | null }>(
          'SELECT owner,worker_id,lease_until FROM api_v2_worker_leases WHERE singleton FOR UPDATE',
        )
      ).rows[0];
      if (!row || row.owner !== 'V2') return null;
      if (
        row.lease_until &&
        row.lease_until > new Date() &&
        row.worker_id !== this.config.API_V2_WORKER_ID
      )
        return null;
      const token = randomUUID();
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
    return this.writer.transaction((db) =>
      this.assertLease(db, fencingToken).then(() =>
        db.query(
          `INSERT INTO api_v2_worker_jobs(kind,dedupe_key,max_attempts,payload)
           VALUES('MAINTENANCE',$1,$2,'{}'::jsonb) ON CONFLICT(dedupe_key) DO NOTHING`,
          [
            `maintenance:${Math.floor(Date.now() / 60_000)}`,
            this.config.API_V2_WORKER_MAX_ATTEMPTS,
          ],
        ),
      ),
    );
  }

  private async assertLease(db: ReadExecutor, fencingToken: string) {
    const row = (
      await db.query(
        `SELECT 1 FROM api_v2_worker_leases
         WHERE singleton AND owner='V2' AND worker_id=$1 AND fencing_token=$2 AND lease_until>now()`,
        [this.config.API_V2_WORKER_ID, fencingToken],
      )
    ).rows[0];
    if (!row) throw new Error('WORKER_FENCE_LOST');
  }

  private process(job: ClaimedJob, fencingToken: string) {
    return this.writer.transaction(async (db) => {
      if (job.kind === 'RECONCILIATION') {
        await db.query(
          `UPDATE api_v2_worker_reconciliation
           SET state='BLOCKED',last_error='PROVIDER_LOOKUP_UNVERIFIED',updated_at=now()
           WHERE id=($1::jsonb->>'reconciliationId')::uuid`,
          [JSON.stringify(job.payload)],
        );
        return this.finish(db, job, fencingToken, 'REQUIRES_OWNER', 'PROVIDER_LOOKUP_UNVERIFIED');
      }
      return this.finish(db, job, fencingToken, 'SUCCEEDED', null);
    });
  }

  private fail(job: ClaimedJob, fencingToken: string, reason: string) {
    return this.writer.transaction(async (db) => {
      const dead = job.attempts >= job.max_attempts;
      await db.query(
        `UPDATE api_v2_worker_jobs
         SET status=$2,lease_owner=NULL,fencing_token=NULL,lease_until=NULL,
             available_at=CASE WHEN $2='RETRY' THEN now()+($3::int * interval '1 millisecond') ELSE available_at END,
             last_error=$4,updated_at=now()
         WHERE id=$1 AND status='RUNNING' AND lease_owner=$5 AND fencing_token=$6`,
        [
          job.id,
          dead ? 'DEAD' : 'RETRY',
          workerBackoffMs(job.attempts),
          reason.slice(0, 160),
          this.config.API_V2_WORKER_ID,
          fencingToken,
        ],
      );
      if (dead)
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

  private finish(
    db: ReadExecutor,
    job: ClaimedJob,
    fencingToken: string,
    status: 'SUCCEEDED' | 'REQUIRES_OWNER',
    error: string | null,
  ) {
    return db.query(
      `UPDATE api_v2_worker_jobs SET status=$2,lease_owner=NULL,fencing_token=NULL,lease_until=NULL,
       last_error=$3,updated_at=now()
       WHERE id=$1 AND status='RUNNING' AND lease_owner=$4 AND fencing_token=$5`,
      [job.id, status, error, this.config.API_V2_WORKER_ID, fencingToken],
    );
  }

  private releaseLease() {
    return this.writer.transaction((db) =>
      db.query(
        `UPDATE api_v2_worker_leases SET worker_id=NULL,fencing_token=NULL,lease_until=NULL,
         heartbeat_at=NULL,updated_at=now() WHERE singleton AND owner='V2' AND worker_id=$1`,
        [this.config.API_V2_WORKER_ID],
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
      };
    });
  }
}
