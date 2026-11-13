import type { Pool } from '@sumistore/database';
import {
  createPerformanceTrace,
  runWithPerformanceTrace,
  performanceSummary,
} from '@sumistore/config';
import {
  claimJob,
  completeJob,
  failJob,
  heartbeat,
  recoverExpiredJobs,
  retryBackoffMs,
  type ClaimedJob,
  type JobKind,
} from '@sumistore/database';

export type FoundationHandler = (job: ClaimedJob, signal: AbortSignal) => Promise<void>;
export type RunnerOptions = {
  pool: Pool;
  workerId: string;
  handlers: Partial<Record<JobKind, FoundationHandler>>;
  leaseSeconds?: number;
  heartbeatSeconds?: number;
  pollMs?: number;
  liveFulfillmentOnly?: boolean;
  beforeTick?: () => Promise<unknown>;
  onProgress?: (healthy: boolean) => void;
};
export function createWorkerRunner(options: RunnerOptions) {
  const leaseSeconds = options.leaseSeconds ?? 60;
  const heartbeatSeconds = options.heartbeatSeconds ?? 15;
  if (heartbeatSeconds <= 0 || heartbeatSeconds >= leaseSeconds)
    throw new Error('heartbeat interval must be shorter than lease');
  const controller = new AbortController();
  let running: Promise<void> | undefined;
  const kinds = Object.keys(options.handlers) as JobKind[];
  async function tick(): Promise<boolean> {
    // A shutdown signal is a hard boundary: do not start readiness, recovery,
    // or any other database work after the runner has been asked to stop.
    if (controller.signal.aborted) return false;
    await options.beforeTick?.();
    // A disabled worker has no claimable work. Avoid opening a recovery
    // transaction on every poll while preserving the beforeTick lifecycle
    // hook used by enabled fulfillment runtimes.
    if (!kinds.length || controller.signal.aborted) return false;
    await recoverExpiredJobs(options.pool);
    options.onProgress?.(true);
    const job = await claimJob(
      options.pool,
      options.workerId,
      kinds,
      leaseSeconds,
      options.liveFulfillmentOnly,
    );
    if (!job) return false;
    const jobStartedAt = Date.now();
    const trace = createPerformanceTrace(job.id);
    if (job.kind === 'CATALOG_SYNC')
      console.info(
        JSON.stringify({
          service: 'worker',
          event: 'queue.claim',
          jobId: job.id,
          kind: job.kind,
          attempt: job.attempts,
          leaseSeconds,
        }),
      );
    let fenceLost = false;
    let heartbeatPending = false;
    let outcome = 'running';
    let errorCode: string | undefined;
    const timer = setInterval(() => {
      // Avoid stacking renewal queries when the database is slower than the interval.
      if (heartbeatPending) return;
      heartbeatPending = true;
      void runWithPerformanceTrace(trace, () => heartbeat(options.pool, job, leaseSeconds))
        .then((ok) => {
          if (!ok) fenceLost = true;
          options.onProgress?.(ok);
        })
        .catch(() => {
          fenceLost = true;
          options.onProgress?.(false);
        })
        .finally(() => {
          heartbeatPending = false;
        });
    }, heartbeatSeconds * 1000);
    await runWithPerformanceTrace(trace, async () => {
      try {
        const handler = options.handlers[job.kind];
        if (!handler) throw new Error('HANDLER_NOT_REGISTERED');
        await handler(job, controller.signal);
        if (controller.signal.aborted) {
          outcome = 'shutdown_release';
          await failJob(options.pool, job, 'SHUTDOWN_RELEASE', new Date());
        } else if (!fenceLost) {
          const completed = await completeJob(options.pool, job);
          outcome = completed ? 'succeeded' : 'completion_not_applied';
        } else outcome = 'lease_lost';
      } catch {
        errorCode = 'HANDLER_FAILED';
        if (job.kind === 'DELIVERY' || job.kind === 'PURCHASE') {
          // Keep STARTED dispatch records leased for the fulfillment recovery path.
          // Never generically requeue an ambiguous external side effect.
          outcome = 'external_side_effect_requires_reconciliation';
        } else if (!fenceLost) {
          const retryAt = new Date(Date.now() + retryBackoffMs(job.attempts));
          const failed = await failJob(options.pool, job, errorCode, retryAt);
          outcome = failed ? 'retry_scheduled' : 'failure_update_not_applied';
        } else outcome = 'lease_lost';
      } finally {
        clearInterval(timer);
        console.info(
          JSON.stringify({
            service: 'worker',
            event: 'queue.handler.end',
            correlationId: trace.correlationId,
            ...performanceSummary(trace),
            jobId: job.id,
            kind: job.kind,
            outcome,
            ...(errorCode ? { errorCode } : {}),
            durationMs: Date.now() - jobStartedAt,
          }),
        );
      }
    });
    return true;
  }
  return {
    tick,
    start(): Promise<void> {
      if (running) return running;
      running = (async () => {
        while (!controller.signal.aborted) {
          try {
            await tick();
          } catch {
            // Retry the next poll across transient database outages, without
            // exposing connection strings or the original error message.
            console.error(JSON.stringify({ service: 'worker', code: 'WORKER_DB_UNAVAILABLE' }));
          }
          if (!controller.signal.aborted)
            await new Promise<void>((resolve) => {
              const finish = () => {
                clearTimeout(timer);
                controller.signal.removeEventListener('abort', finish);
                resolve();
              };
              const timer = setTimeout(finish, options.pollMs ?? 1000);
              controller.signal.addEventListener('abort', finish, { once: true });
            });
        }
      })();
      return running;
    },
    async stop(): Promise<void> {
      controller.abort();
      await running;
    },
  };
}
