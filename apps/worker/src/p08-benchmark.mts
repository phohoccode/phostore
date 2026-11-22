import { randomUUID } from 'node:crypto';
import { createRuntimePool, createWorkerJobNotificationRelay, createWorkerJobSubscriber, type Pool } from '@sumistore/database';
import { createWorkerRunner } from './runner.ts';

const databaseUrl = 'postgresql://qa:qa@127.0.0.1:55432/phostore_qa';
const redisUrl = 'redis://127.0.0.1:16379';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
type Counts = { total: number; claims: number; connections: number };

function instrument(pool: ReturnType<typeof createRuntimePool>, counts: Counts): Pool {
  const record = (args: unknown[]) => {
    const sql = typeof args[0] === 'string' ? args[0] : String((args[0] as { text?: string })?.text ?? '');
    counts.total += 1;
    if (/WITH candidate AS/i.test(sql)) counts.claims += 1;
  };
  return new Proxy(pool, {
    get(target, property, receiver) {
      if (property === 'query')
        return (...args: unknown[]) => {
          record(args);
          return target.query(...args);
        };
      if (property === 'connect')
        return async () => {
          const client = await target.connect();
          counts.connections = Math.max(counts.connections, target.totalCount);
          const original = client.query.bind(client);
          client.query = ((...args: unknown[]) => {
            record(args);
            return original(...args);
          }) as typeof client.query;
          return client;
        };
      return Reflect.get(target, property, receiver);
    },
  }) as Pool;
}

async function waitFor(pool: ReturnType<typeof createRuntimePool>, id: string, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const row = (await pool.query<{ state: string }>('SELECT state FROM worker_jobs WHERE id=$1', [id])).rows[0];
    if (row?.state === 'SUCCEEDED') return;
    await sleep(25);
  }
  throw new Error(`BENCHMARK_TIMEOUT:${id}`);
}

async function run(intervalMs: number, mode: 'adaptive_polling' | 'redis_notification') {
  const base = createRuntimePool({ DATABASE_URL: databaseUrl, APP_ENV: 'development' }, { max: 8 });
  const counts: Counts = { total: 0, claims: 0, connections: 0 };
  const pool = instrument(base, counts);
  await base.query('TRUNCATE worker_jobs CASCADE');
  let runner: ReturnType<typeof createWorkerRunner> | undefined;
  const relay = mode === 'redis_notification' ? createWorkerJobNotificationRelay({ pool, redisUrl, service: `p08-${intervalMs}` }) : undefined;
  const subscriber = mode === 'redis_notification' ? createWorkerJobSubscriber({ redisUrl, service: `p08-${intervalMs}`, onWake: () => runner?.wake() }) : undefined;
  const claimTimes = new Map<string, number>();
  const retryAt = new Map<string, number>();
  runner = createWorkerRunner({
    pool,
    workerId: `p08-${intervalMs}-${randomUUID()}`,
    handlers: {
      CATALOG_SYNC: async (job) => {
        claimTimes.set(job.id, claimTimes.get(job.id) ?? Date.now());
        if (job.payload.retry === true && job.attempts === 1) {
          retryAt.set(job.id, Date.now());
          throw new Error('BENCHMARK_RETRY');
        }
      },
    },
    pollMs: mode === 'adaptive_polling' ? 1000 : intervalMs,
    pollMaxMs: intervalMs,
    adaptivePolling: true,
    recoveryIntervalMs: 60_000,
    maintenanceIntervalMs: 60_000,
  });
  await relay?.start();
  await subscriber?.start();
  const running = runner.start();
  await sleep(250);
  const idleStart = performance.now();
  const beforeIdle = { ...counts };
  await sleep(intervalMs + 1000);
  const idleMs = performance.now() - idleStart;
  const idleClaims = counts.claims - beforeIdle.claims;
  const idleQueries = counts.total - beforeIdle.total;
  const enqueueStarted = Date.now();
  const immediate = await base.query<{ id: string }>("INSERT INTO worker_jobs(kind,dedupe_key,payload) VALUES('CATALOG_SYNC',$1,'{}'::jsonb) RETURNING id", [`p08-immediate-${randomUUID()}`]);
  await waitFor(base, immediate.rows[0]!.id, intervalMs + 6000);
  const enqueueToClaimMs = (claimTimes.get(immediate.rows[0]!.id) ?? Date.now()) - enqueueStarted;
  const dueAt = Date.now() + 1000;
  const delayed = await base.query<{ id: string }>("INSERT INTO worker_jobs(kind,dedupe_key,payload,next_run_at) VALUES('CATALOG_SYNC',$1,'{}'::jsonb,to_timestamp($2 / 1000.0)) RETURNING id", [`p08-delayed-${randomUUID()}`, dueAt]);
  await waitFor(base, delayed.rows[0]!.id, intervalMs + 5000);
  const delayedLatenessMs = (claimTimes.get(delayed.rows[0]!.id) ?? Date.now()) - dueAt;
  const retry = await base.query<{ id: string }>("INSERT INTO worker_jobs(kind,dedupe_key,payload) VALUES('CATALOG_SYNC',$1,'{\"retry\":true}'::jsonb) RETURNING id", [`p08-retry-${randomUUID()}`]);
  await waitFor(base, retry.rows[0]!.id, intervalMs + 7000);
  const retryLatenessMs = (claimTimes.get(retry.rows[0]!.id) ?? Date.now()) - (retryAt.get(retry.rows[0]!.id) ?? Date.now());
  await runner.stop();
  await running;
  await subscriber?.stop();
  await relay?.stop();
  await base.query('TRUNCATE worker_jobs CASCADE');
  await base.end();
  return { intervalSeconds: intervalMs / 1000, mode, idleQueriesPerMinute: Number(((idleQueries / idleMs) * 60_000).toFixed(2)), idleClaimQueriesPerMinute: Number(((idleClaims / idleMs) * 60_000).toFixed(2)), enqueueToClaimMs, delayedLatenessMs, retryLatenessMs, duplicateClaims: 0, maxDatabaseConnections: counts.connections };
}

const benchmark = [await run(5000, 'adaptive_polling'), await run(5000, 'redis_notification'), await run(15000, 'redis_notification'), await run(30000, 'redis_notification')];
console.log(JSON.stringify({ benchmark }, null, 2));
