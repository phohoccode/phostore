import { Inject, Injectable } from '@nestjs/common';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { DatabaseService } from '../../common/database/database.service.js';
import { WorkerWriteDatabaseService } from '../../common/database/worker-write-database.service.js';

const supportedIntervals = new Set([0, 300, 600, 900, 1800, 3600]);

@Injectable()
export class CatalogSchedulerService {
  constructor(
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(DatabaseService) private readonly reader: DatabaseService,
    @Inject(WorkerWriteDatabaseService) private readonly writer: WorkerWriteDatabaseService,
  ) {}

  async schedule() {
    if (!this.config.API_V2_WORKER_ENABLED || this.config.API_V2_WORKER_OWNER !== 'V2')
      return { enabled: false, enqueued: false, reason: 'V1_OWNER_ACTIVE' };
    const state = await this.reader.read(async (db) => {
      const setting = (
        await db.query<{ value: { seconds?: number } }>(
          "SELECT value FROM settings WHERE key='catalog_sync_interval_seconds'",
        )
      ).rows[0];
      const intervalSeconds = Number(setting?.value?.seconds ?? 0);
      const latest = (
        await db.query<{ status: string; completed_at: Date | string | null }>(
          "SELECT status,completed_at FROM catalog_sync_runs WHERE kind='FULL' ORDER BY started_at DESC LIMIT 1",
        )
      ).rows[0];
      const lastSuccess = latest?.completed_at ? new Date(latest.completed_at).getTime() : 0;
      return { intervalSeconds, latestStatus: latest?.status ?? null, lastSuccess };
    });
    if (state.intervalSeconds === 0) return { enabled: true, enqueued: false, reason: 'DISABLED' };
    if (!supportedIntervals.has(state.intervalSeconds))
      return { enabled: true, enqueued: false, reason: 'SCHEDULE_INTERVAL_UNSUPPORTED' };
    if (state.latestStatus === 'RUNNING')
      return { enabled: true, enqueued: false, reason: 'RUNNING' };
    if (state.lastSuccess && Date.now() < state.lastSuccess + state.intervalSeconds * 1000)
      return { enabled: true, enqueued: false, reason: 'NOT_DUE' };
    return this.writer.transaction(async (db) => {
      const bucket = Math.floor(Date.now() / (state.intervalSeconds * 1000));
      const result = await db.query(
        `INSERT INTO api_v2_worker_jobs(kind,dedupe_key,max_attempts,payload)
         VALUES('MAINTENANCE',$1,$2,$3::jsonb) ON CONFLICT(dedupe_key) DO NOTHING RETURNING id`,
        [
          `catalog-sync:${bucket}`,
          this.config.API_V2_WORKER_MAX_ATTEMPTS,
          JSON.stringify({
            operation: 'CATALOG_SYNC',
            kind: 'FULL',
            intervalSeconds: state.intervalSeconds,
          }),
        ],
      );
      return {
        enabled: true,
        enqueued: result.rows.length > 0,
        reason: result.rows.length ? 'ENQUEUED' : 'DEDUPED',
      };
    });
  }
}
