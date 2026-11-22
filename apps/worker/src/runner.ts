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
  pollMaxMs?: number;
  adaptivePolling?: boolean;
  recoveryIntervalMs?: number;
  maintenanceIntervalMs?: number;
  onMetrics?: (metrics: WorkerRunnerMetrics) => void;
  liveFulfillmentOnly?: boolean;
  beforeTick?: () => Promise<unknown>;
  maintenance?: () => Promise<unknown>;
  onProgress?: (healthy: boolean) => void;
};
export type WorkerRunnerMetrics = {
  emptyPolls: number;
  claimAttempts: number;
  recoveryRuns: number;
  recoveredJobs: number;
  lastClaimLatencyMs: number | null;
};
export function createWorkerRunner(options: RunnerOptions) {
  const leaseSeconds = options.leaseSeconds ?? 60;
  const heartbeatSeconds = options.heartbeatSeconds ?? 15;
  if (heartbeatSeconds <= 0 || heartbeatSeconds >= leaseSeconds)
    throw new Error('heartbeat interval must be shorter than lease');
  const controller = new AbortController();
  let running: Promise<void> | undefined;
  const kinds = Object.keys(options.handlers) as JobKind[];
  const initialPollMs = Math.max(100, options.pollMs ?? 1000);
  const configuredPollMaxMs = Math.max(initialPollMs, options.pollMaxMs ?? 5000);
  const pollMaxMs =
    options.adaptivePolling === false ? Math.min(5000, configuredPollMaxMs) : configuredPollMaxMs;
  const recoveryIntervalMs = Math.max(1000, options.recoveryIntervalMs ?? 15000);
  const maintenanceIntervalMs = Math.max(1000, options.maintenanceIntervalMs ?? 15000);
  let nextRecoveryAt = 0;
  let nextMaintenanceAt = 0;
  let emptyPolls = 0;
  let claimAttempts = 0;
  let recoveryRuns = 0;
  let recoveredJobs = 0;
  let lastClaimLatencyMs: number | null = null;
  let lastMetricsAt = Date.now();
  let wakeRequested = false;
  let wakeWaiter: (() => void) | undefined;
  const pollSteps =
    options.adaptivePolling === false
      ? [pollMaxMs]
      : [initialPollMs, Math.min(2000, pollMaxMs), Math.min(3000, pollMaxMs), pollMaxMs];
  const emitMetrics = () => {
    if (Date.now() - lastMetricsAt < 60000) return;
    options.onMetrics?.({
      emptyPolls,
      claimAttempts,
      recoveryRuns,
      recoveredJobs,
      lastClaimLatencyMs,
    });
    emptyPolls = 0;
    claimAttempts = 0;
    recoveryRuns = 0;
    recoveredJobs = 0;
    lastMetricsAt = Date.now();
  };
  async function tick(): Promise<boolean> {
    // A shutdown signal is a hard boundary: do not start readiness, recovery,
    // or any other database work after the runner has been asked to stop.
    if (controller.signal.aborted) return false;
    if (options.maintenance) {
      if (Date.now() >= nextMaintenanceAt) {
        await options.maintenance();
        nextMaintenanceAt = Date.now() + maintenanceIntervalMs;
      }
    } else {
      // Keep the legacy hook per tick for test harnesses and callers that use
      // it for claim-local recovery. Production wiring uses `maintenance` so
      // recovery and notification work follow their configured cadence.
      await options.beforeTick?.();
    }
    // A disabled worker has no claimable work. Avoid opening a recovery
    // transaction on every poll while preserving the beforeTick lifecycle
    // hook used by enabled fulfillment runtimes.
    if (!kinds.length || controller.signal.aborted) return false;
    if (Date.now() >= nextRecoveryAt) {
      recoveryRuns += 1;
      recoveredJobs += await recoverExpiredJobs(options.pool);
      nextRecoveryAt = Date.now() + recoveryIntervalMs;
    }
    options.onProgress?.(true);
    claimAttempts += 1;
    const claimStartedAt = Date.now();
    const job = await claimJob(
      options.pool,
      options.workerId,
      kinds,
      leaseSeconds,
      options.liveFulfillmentOnly,
    );
    lastClaimLatencyMs = Date.now() - claimStartedAt;
    if (!job) {
      emptyPolls += 1;
      emitMetrics();
      return false;
    }
    emitMetrics();
    emptyPolls = 0;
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
  function wake() {
    wakeRequested = true;
    wakeWaiter?.();
    wakeWaiter = undefined;
  }
  async function waitForNextPoll(delayMs: number) {
    if (controller.signal.aborted || wakeRequested) {
      wakeRequested = false;
      return;
    }
    await new Promise<void>((resolve) => {
      const finish = () => {
        if (timer) clearTimeout(timer);
        wakeWaiter = undefined;
        controller.signal.removeEventListener('abort', finish);
        wakeRequested = false;
        resolve();
      };
      const timer = setTimeout(finish, delayMs);
      wakeWaiter = finish;
      controller.signal.addEventListener('abort', finish, { once: true });
    });
  }
  return {
    tick,
    wake,
    start(): Promise<void> {
      if (running) return running;
      running = (async () => {
        let backoffStep = 0;
        while (!controller.signal.aborted) {
          try {
            const claimed = await tick();
            backoffStep = claimed ? 0 : Math.min(backoffStep + 1, pollSteps.length - 1);
          } catch {
            // Retry the next poll across transient database outages, without
            // exposing connection strings or the original error message.
            console.error(JSON.stringify({ service: 'worker', code: 'WORKER_DB_UNAVAILABLE' }));
            backoffStep = Math.min(backoffStep + 1, pollSteps.length - 1);
          }
          if (!controller.signal.aborted) {
            const step = pollSteps[backoffStep] ?? pollMaxMs;
            const jitter = Math.floor(Math.random() * Math.min(250, Math.max(1, step / 10)));
            await waitForNextPoll(options.adaptivePolling === false ? step : step + jitter);
          }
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
