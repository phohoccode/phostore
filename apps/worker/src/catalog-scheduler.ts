import cron, { type ScheduledTask } from 'node-cron';
import { failJob, type ClaimedJob, type Pool } from '@sumistore/database';
import {
  CatalogError,
  SUPPLIER_SYNC_INTERVAL_SECONDS,
  type CatalogRepository,
  type CatalogSync,
  type SyncInput,
  type CanbosoReadService,
  type SupplierBalanceSync,
  type VuaviaReadService,
  type NghienaiReadService,
} from '@sumistore/catalog';

export const CATALOG_INTERVALS = SUPPLIER_SYNC_INTERVAL_SECONDS;
const PARTNER_VALID_INTERVALS = new Set<number>(CATALOG_INTERVALS);

function partnerIntervalSeconds(raw: unknown): number {
  return typeof raw === 'number' && Number.isInteger(raw) && PARTNER_VALID_INTERVALS.has(raw)
    ? raw
    : 60;
}

function adjustPartnerNextRun(
  prevSeconds: number,
  nextSeconds: number,
  currentNextAt: number,
  now: number,
): number {
  if (nextSeconds === 0) return 0;
  if (prevSeconds === 0) return now;
  if (prevSeconds !== nextSeconds) return Math.min(currentNextAt || now, now + nextSeconds * 1000);
  return currentNextAt;
}
export type SchedulerOptions = {
  pool: Pool;
  sync: CatalogSync | undefined;
  repository: CatalogRepository;
  /** Deployment-managed default. Owner-edited DB settings remain authoritative. */
  intervalSeconds?: number;
  /** CanBoSo read snapshots have a 60-second freshness contract and run independently. */
  canbosoRead?: CanbosoReadService;
  /** Refreshes all enabled supplier balances registered by the catalog runtime. */
  balanceSync?: SupplierBalanceSync;
  vuaviaRead?: VuaviaReadService;
  nghienaiRead?: NghienaiReadService;
  now?: () => number;
};

/** Cron is only a wakeup. The schedule, job and singleton execution live in PostgreSQL. */
export function createCatalogScheduler(options: SchedulerOptions) {
  let task: ScheduledTask | undefined;
  let stopped = false;
  let active: Promise<void> | undefined;
  let finish!: () => void;
  let lifetime: Promise<void> | undefined;
  let nextCanbosoReadAt = 0;
  let nextMultiSupplierBalanceAt = 0;
  let nextVuaviaReadAt = 0;
  let vuaviaRefresh: Promise<void> | undefined;
  let nextNghienaiReadAt = 0;
  let nghienaiRefresh: Promise<void> | undefined;
  let prevCanbosoInterval = 60;
  let prevVuaviaInterval = 60;
  let prevNghienaiInterval = 60;

  function launchSnapshotRefresh(
    supplierId: 'vuavia' | 'nghienai',
    service: VuaviaReadService | NghienaiReadService,
    endpoints: readonly ('products' | 'balance')[],
    failCode: string,
    onDone: () => void,
  ): Promise<void> {
    // Full pagination may take 120s. Its own DB lock/cooldown protects refreshes;
    // do not hold up existing suppliers or their durable scheduling work.
    return (async () => {
      for (const endpoint of endpoints) {
        try {
          await service.refreshMetadata(endpoint);
        } catch {
          console.warn(
            JSON.stringify({
              service: 'catalog-scheduler',
              supplierId,
              endpoint,
              code: failCode,
            }),
          );
        }
      }
    })().finally(onDone);
  }

  async function tick() {
    if (stopped) return;
    const client = await options.pool.connect();
    let locked = false;
    try {
      locked = (
        await client.query(
          'SELECT pg_try_advisory_lock(73100003,hashtext(current_schema())) AS locked',
        )
      ).rows[0].locked as boolean;
      if (!locked) return;
      const now = options.now?.() ?? Date.now();
      const rows = (
        await client.query(
          "SELECT key,value,updated_at,updated_by FROM settings WHERE key IN ('catalog_sync_interval_seconds','supplier_sync_intervals','catalog_sync_scheduler')",
        )
      ).rows;
      const rawPartnerIntervals = rows.find((r) => r.key === 'supplier_sync_intervals')?.value as
        | Record<string, unknown>
        | undefined;
      const canbosoInterval = partnerIntervalSeconds(rawPartnerIntervals?.canboso);
      const vuaviaInterval = partnerIntervalSeconds(rawPartnerIntervals?.vuavia);
      const nghienaiInterval = partnerIntervalSeconds(rawPartnerIntervals?.nghienai);

      nextCanbosoReadAt = adjustPartnerNextRun(
        prevCanbosoInterval,
        canbosoInterval,
        nextCanbosoReadAt,
        now,
      );
      nextVuaviaReadAt = adjustPartnerNextRun(
        prevVuaviaInterval,
        vuaviaInterval,
        nextVuaviaReadAt,
        now,
      );
      nextNghienaiReadAt = adjustPartnerNextRun(
        prevNghienaiInterval,
        nghienaiInterval,
        nextNghienaiReadAt,
        now,
      );
      prevCanbosoInterval = canbosoInterval;
      prevVuaviaInterval = vuaviaInterval;
      prevNghienaiInterval = nghienaiInterval;

      if (
        vuaviaInterval > 0 &&
        options.vuaviaRead?.isConfigured &&
        !vuaviaRefresh &&
        now >= nextVuaviaReadAt
      ) {
        const delayMs = vuaviaInterval * 1000;
        nextVuaviaReadAt = now + delayMs;
        const endpoints: Array<'products' | 'balance'> = options.balanceSync
          ? ['products']
          : ['products', 'balance'];
        vuaviaRefresh = launchSnapshotRefresh(
          'vuavia',
          options.vuaviaRead,
          endpoints,
          'VUAVIA_REFRESH_FAILED',
          () => {
            if (!options.now) nextVuaviaReadAt = Date.now() + delayMs;
            vuaviaRefresh = undefined;
          },
        );
      }
      if (
        nghienaiInterval > 0 &&
        options.nghienaiRead?.isConfigured &&
        !nghienaiRefresh &&
        now >= nextNghienaiReadAt
      ) {
        const delayMs = nghienaiInterval * 1000;
        nextNghienaiReadAt = now + delayMs;
        const endpoints: Array<'products' | 'balance'> = options.balanceSync
          ? ['products']
          : ['products', 'balance'];
        nghienaiRefresh = launchSnapshotRefresh(
          'nghienai',
          options.nghienaiRead,
          endpoints,
          'NGHIENAI_REFRESH_FAILED',
          () => {
            if (!options.now) nextNghienaiReadAt = Date.now() + delayMs;
            nghienaiRefresh = undefined;
          },
        );
      }
      if (canbosoInterval > 0 && options.canbosoRead && now >= nextCanbosoReadAt) {
        const endpoints: Array<'products' | 'balance'> = options.balanceSync
          ? ['products']
          : ['products', 'balance'];
        for (const endpoint of endpoints) {
          try {
            await options.canbosoRead.refreshMetadata(endpoint);
          } catch (error) {
            const rawCode = error instanceof Error ? error.message : '';
            const code = /^[A-Z0-9_:-]{1,80}$/.test(rawCode) ? rawCode : 'CANBOSO_READ_FAILED';
            console.warn(
              JSON.stringify({
                service: 'catalog-scheduler',
                event: 'canboso.refresh.failed',
                endpoint,
                code,
              }),
            );
          }
        }
        nextCanbosoReadAt = now + canbosoInterval * 1000;
      }
      if (options.balanceSync && now >= nextMultiSupplierBalanceAt) {
        try {
          const results = await options.balanceSync.refreshAll();
          for (const result of results) {
            if (result.status === 'FAILED')
              console.warn(
                JSON.stringify({
                  service: 'catalog-scheduler',
                  event: 'supplier.balance.refresh.failed',
                  supplierId: result.supplierId,
                  code: result.errorCode,
                }),
              );
          }
        } catch (error) {
          const rawCode = error instanceof Error ? error.message : '';
          const code = /^[A-Z0-9_:-]{1,80}$/.test(rawCode)
            ? rawCode
            : 'SUPPLIER_BALANCE_REFRESH_FAILED';
          console.warn(
            JSON.stringify({
              service: 'catalog-scheduler',
              event: 'supplier.balance.refresh.failed',
              supplierId: 'all',
              code,
            }),
          );
        }
        nextMultiSupplierBalanceAt = now + 60_000;
      }
      const config = rows.find((r) => r.key === 'catalog_sync_interval_seconds');
      const previous = rows.find((r) => r.key === 'catalog_sync_scheduler')?.value ?? {};
      const envSeconds = options.intervalSeconds;
      const storedSeconds = Number(config?.value?.seconds ?? 0);
      const deploymentManaged = Boolean(
        envSeconds !== undefined && (!config || config.updated_by == null),
      );
      const seconds = deploymentManaged ? envSeconds! : storedSeconds;
      if (deploymentManaged && (!config || storedSeconds !== seconds)) {
        await client.query(
          `INSERT INTO settings(key,value,updated_by)
           VALUES('catalog_sync_interval_seconds',jsonb_build_object('seconds',$1::integer),NULL)
           ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=NULL,updated_at=now()`,
          [seconds],
        );
      }
      const supported = CATALOG_INTERVALS.includes(seconds as (typeof CATALOG_INTERVALS)[number]);
      const latest = (
        await client.query(
          "SELECT status,error_code,completed_at FROM catalog_sync_runs WHERE kind='FULL' ORDER BY started_at DESC LIMIT 1",
        )
      ).rows[0];
      const lastSuccess = (
        await client.query(
          "SELECT max(completed_at) AS at FROM catalog_sync_runs WHERE kind='FULL' AND status='SUCCEEDED'",
        )
      ).rows[0]?.at;
      const lastBalanceSuccess = (
        await client.query(
          "SELECT max(completed_at) AS at FROM catalog_sync_runs WHERE kind='BALANCE' AND status='SUCCEEDED'",
        )
      ).rows[0]?.at;
      const lastSuccessAt = lastSuccess ? new Date(lastSuccess).toISOString() : null;
      let next = previous.nextRunAt ? new Date(previous.nextRunAt).getTime() : 0;
      let nextBalance = previous.nextBalanceRunAt
        ? new Date(previous.nextBalanceRunAt).getTime()
        : 0;
      if (options.balanceSync) nextBalance = 0;
      const changed = previous.appliedIntervalSeconds !== seconds;
      let status =
        seconds === 0
          ? 'DISABLED'
          : !supported || !options.sync
            ? 'UNAVAILABLE'
            : latest?.status === 'RUNNING'
              ? 'RUNNING'
              : latest?.status === 'FAILED'
                ? 'ERROR'
                : 'IDLE';
      let lastError = !supported
        ? 'SCHEDULE_INTERVAL_UNSUPPORTED'
        : seconds && !options.sync
          ? 'SUPPLIER_CONFIG_OR_CONSENT_MISSING'
          : latest?.status === 'FAILED'
            ? latest.error_code
            : null;
      if (seconds && supported && options.sync) {
        if (!next || changed)
          next = lastSuccess
            ? Math.max(now, new Date(lastSuccess).getTime() + seconds * 1000)
            : now;
        if (now >= next) {
          try {
            await options.sync.start(
              {
                kind: 'FULL',
                trigger: !lastSuccessAt && !previous.lastEnqueuedAt ? 'startup' : 'scheduled',
              },
              'system:catalog-scheduler',
            );
            previous.lastEnqueuedAt = new Date(now).toISOString();
            status = 'RUNNING';
            lastError = null;
          } catch (error) {
            if (!(error instanceof CatalogError && error.code === 'SYNC_ALREADY_RUNNING'))
              throw error;
            status = 'RUNNING';
          }
          // Coalesce missed slots; even failures wait one complete interval.
          next = now + seconds * 1000;
        }
        if (!options.balanceSync && (!nextBalance || changed))
          nextBalance = lastBalanceSuccess
            ? Math.max(now, new Date(lastBalanceSuccess).getTime() + seconds * 1000)
            : now;
        if (!options.balanceSync && now >= nextBalance) {
          const catalogJob = (
            await client.query(
              "SELECT 1 FROM worker_jobs WHERE kind='CATALOG_SYNC' AND state IN ('QUEUED','RUNNING') LIMIT 1",
            )
          ).rowCount;
          if (!catalogJob) {
            try {
              await options.sync.start(
                { kind: 'BALANCE', trigger: 'scheduled' },
                'system:catalog-scheduler',
              );
              previous.lastBalanceEnqueuedAt = new Date(now).toISOString();
            } catch (error) {
              if (!(error instanceof CatalogError && error.code === 'SYNC_ALREADY_RUNNING'))
                throw error;
            }
            // Coalesce missed slots; a queued/running catalog job gets its own turn first.
            nextBalance = now + seconds * 1000;
          }
        }
      } else {
        next = 0;
        if (!options.balanceSync) nextBalance = 0;
      }
      await client.query(
        `INSERT INTO settings(key,value) VALUES('catalog_sync_scheduler',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()`,
        [
          JSON.stringify({
            status,
            lastError,
            nextRunAt: next ? new Date(next).toISOString() : null,
            nextBalanceRunAt: nextBalance ? new Date(nextBalance).toISOString() : null,
            lastHeartbeatAt: new Date(now).toISOString(),
            lastSuccessAt,
            lastRunStatus: latest?.status ?? null,
            appliedIntervalSeconds: seconds,
            configSource: deploymentManaged ? 'env' : 'admin',
            lastEnqueuedAt: previous.lastEnqueuedAt ?? null,
            lastBalanceEnqueuedAt: previous.lastBalanceEnqueuedAt ?? null,
          }),
        ],
      );
    } finally {
      if (locked)
        await client
          .query('SELECT pg_advisory_unlock(73100003,hashtext(current_schema()))')
          .catch(() => {});
      client.release();
    }
  }
  async function safeTick() {
    try {
      await tick();
    } catch {
      // A DB outage must not terminate Worker or expose connection/credential text.
      console.error(
        JSON.stringify({ service: 'catalog-scheduler', code: 'SCHEDULER_DB_UNAVAILABLE' }),
      );
    }
  }
  return {
    tick,
    start(): Promise<void> {
      if (lifetime) return lifetime;
      lifetime = new Promise<void>((resolve) => {
        finish = resolve;
      });
      active = safeTick();
      task = cron.schedule(
        '*/10 * * * * *',
        async () => {
          active = safeTick();
          await active;
        },
        { noOverlap: true },
      );
      return lifetime;
    },
    async stop() {
      stopped = true;
      await task?.destroy();
      await active;
      await vuaviaRefresh;
      await nghienaiRefresh;
      finish?.();
    },
  };
}

export function catalogJobHandler(options: SchedulerOptions) {
  return async (job: ClaimedJob) => {
    const startedAt = Date.now();
    if (!options.sync) {
      await failJob(options.pool, job, 'SUPPLIER_CONFIG_OR_CONSENT_MISSING');
      return;
    }
    const runId = job.payload.runId;
    const input = job.payload.input as SyncInput;
    if (
      typeof runId !== 'string' ||
      !input ||
      !['FULL', 'PARTIAL', 'PRODUCT', 'BALANCE'].includes(input.kind)
    ) {
      await failJob(options.pool, job, 'INVALID_CATALOG_JOB');
      return;
    }
    await options.sync.executeQueued(runId, input);
    const run = (await options.repository.runs(runId))[0];
    console.info(
      JSON.stringify({
        service: 'catalog-worker',
        event: 'catalog.job.end',
        jobId: job.id,
        runId,
        kind: input.kind,
        status: run?.status ?? 'MISSING',
        errorCode: run?.errorCode ?? null,
        durationMs: Date.now() - startedAt,
      }),
    );
    if (run?.status !== 'SUCCEEDED')
      await failJob(options.pool, job, run?.errorCode ?? 'CATALOG_SYNC_FAILED');
  };
}
