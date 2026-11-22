import { createDatabaseReadiness, writeRuntimeHealth, type Pool } from '@sumistore/database';

/** Independent of job execution. Renew capability TTL only while runner/job lease progresses. */
export function createWorkerObservability(options: {
  pool: Pool;
  heartbeatSeconds: number;
  leaseSeconds: number;
  capabilities: Record<string, 'READY' | 'DISABLED'>;
  renew?: () => Promise<void>;
}) {
  const check = createDatabaseReadiness(options.pool, {
    role: 'worker',
    onMetrics: (metrics: { fullChecks: number }) =>
      console.info(JSON.stringify({ service: 'worker', event: 'readiness.metrics', ...metrics })),
  });
  let progressAt = Date.now();
  let fenceLost = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let pending: Promise<void> | undefined;
  let stopped = false;
  let heartbeatUpdates = 0;
  let metricsAt = Date.now();
  async function tick() {
    let ready = !stopped && !fenceLost && Date.now() - progressAt < options.leaseSeconds * 1000;
    let queue: { pending: number; oldestAgeSeconds: number } | undefined;
    try {
      await check();
      const row = (
        await options.pool.query(`SELECT count(*)::int AS pending,
        COALESCE(EXTRACT(EPOCH FROM now()-min(next_run_at)),0)::float8 AS age
        FROM worker_jobs WHERE state='QUEUED' AND next_run_at<=now()`)
      ).rows[0];
      queue = { pending: Number(row.pending), oldestAgeSeconds: Math.max(0, Number(row.age)) };
      if (ready && options.renew) {
        await options.renew();
        heartbeatUpdates += 1;
      }
    } catch {
      ready = false;
    }
    await writeRuntimeHealth({
      service: 'worker',
      ready,
      status: stopped
        ? 'STOPPED'
        : !ready
          ? 'NOT_READY'
          : queue && queue.oldestAgeSeconds > 300
            ? 'DEGRADED'
            : Object.values(options.capabilities).every((v) => v === 'DISABLED')
              ? 'DISABLED'
              : 'READY',
      capabilities: options.capabilities,
      ...(queue ? { queue } : {}),
    });
    if (Date.now() - metricsAt >= 60_000) {
      console.info(
        JSON.stringify({ service: 'worker', event: 'runtime.metrics', heartbeatUpdates }),
      );
      heartbeatUpdates = 0;
      metricsAt = Date.now();
    }
  }
  const pulse = () =>
    (pending ??= tick().finally(() => {
      pending = undefined;
    }));
  return {
    progress(healthy: boolean) {
      fenceLost = !healthy;
      if (healthy) progressAt = Date.now();
    },
    pulse,
    async start() {
      await pulse();
      timer = setInterval(() => {
        void pulse().catch(() => {});
      }, options.heartbeatSeconds * 1000);
    },
    async stop() {
      stopped = true;
      clearInterval(timer);
      await pending;
      await pulse();
    },
  };
}
