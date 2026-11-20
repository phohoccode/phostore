import { Pool, type PoolClient, type PoolConfig, type QueryResultRow } from 'pg';
import { performance } from 'node:perf_hooks';
import {
  createQueryTelemetry,
  measureReturnedData,
  type DatabaseService,
} from './query-telemetry.js';
import {
  beginPerformancePhase,
  currentPerformanceTrace,
  runWithPerformanceTrace,
} from '@sumistore/config';

export type RuntimeAppEnv = 'development' | 'test' | 'production';
export type DatabaseKind = 'local_docker' | 'supabase_postgres';
export type DatabaseTarget = {
  kind: DatabaseKind;
  host: string;
  port: number;
  database: string;
  sslMode: 'disable' | 'require';
};

const localHosts = new Set([
  'localhost',
  '127.0.0.1',
  '[::1]',
  '::1',
  'postgres',
  'db',
  'database',
  'host.docker.internal',
  'gateway.docker.internal',
]);
const instrumentedPools = new WeakSet<Pool>();
const instrumentedClients = new WeakSet<PoolClient>();

function instrumentClient(
  client: PoolClient,
  telemetry?: ReturnType<typeof createQueryTelemetry>,
): PoolClient {
  if (instrumentedClients.has(client)) return client;
  instrumentedClients.add(client);
  const originalQuery = client.query.bind(client) as (...args: unknown[]) => unknown;
  client.query = ((...args: unknown[]) => {
    // Streaming Query/Submittable objects own their event/callback lifecycle.
    // Leave them untouched; ordinary promise/callback query calls are measured.
    const config = args[0];
    if (config && typeof config === 'object' && 'submit' in config) return originalQuery(...args);
    const trace = currentPerformanceTrace();
    const finish = beginPerformancePhase('dbQuery');
    const record = telemetry?.begin(config);
    let completed = false;
    const complete = (ok: boolean, result?: unknown) => {
      if (completed) return;
      completed = true;
      let measurement = { rows: 0, estimatedBytes: 0 };
      if (trace || record) {
        try {
          measurement = measureReturnedData(result);
        } catch {
          /* Numeric telemetry only. */
        }
      }
      finish(ok, measurement);
      record?.(ok, measurement);
    };
    const last = args.at(-1);
    const configCallback =
      config && typeof config === 'object' && 'callback' in config ? config.callback : undefined;
    const callback = typeof last === 'function' ? last : configCallback;
    if (typeof callback === 'function') {
      const measuredCallback = function (this: unknown, ...callbackArgs: unknown[]) {
        complete(!callbackArgs[0], callbackArgs[1]);
        return runWithPerformanceTrace(trace, () => Reflect.apply(callback, this, callbackArgs));
      };
      if (typeof last === 'function') args[args.length - 1] = measuredCallback;
      else args[0] = { ...(config as Record<string, unknown>), callback: measuredCallback };
      try {
        return originalQuery(...args);
      } catch (error) {
        complete(false);
        throw error;
      }
    }
    try {
      const result = originalQuery(...args);
      if (result && typeof (result as PromiseLike<unknown>).then === 'function')
        return Promise.resolve(result).then(
          (value) => {
            complete(true, value);
            return value;
          },
          (error) => {
            complete(false);
            throw error;
          },
        );
      complete(true);
      return result;
    } catch (error) {
      complete(false);
      throw error;
    }
  }) as PoolClient['query'];
  return client;
}

function instrumentPool(pool: Pool, service?: DatabaseService): Pool {
  if (instrumentedPools.has(pool)) return pool;
  instrumentedPools.add(pool);
  const telemetry = service
    ? createQueryTelemetry({
        service,
        emit: (summary) => console.info(JSON.stringify(summary)),
      })
    : undefined;
  if (telemetry) {
    const originalEnd = pool.end.bind(pool) as (...args: unknown[]) => unknown;
    pool.end = ((...args: unknown[]) => {
      telemetry.stop();
      return originalEnd(...args);
    }) as Pool['end'];
  }
  const originalConnect = pool.connect.bind(pool) as (...args: unknown[]) => unknown;
  pool.connect = ((...args: unknown[]) => {
    const trace = currentPerformanceTrace();
    const finish = beginPerformancePhase('dbAcquire');
    const started = performance.now();
    const waiting = pool.waitingCount;
    let acquisitionCompleted = false;
    const acquired = (ok: boolean) => {
      if (acquisitionCompleted) return;
      acquisitionCompleted = true;
      finish(ok);
      telemetry?.acquire(performance.now() - started, ok, waiting);
    };
    const callback = args[0];
    if (typeof callback === 'function') {
      args[0] = (error: unknown, client: PoolClient, release: () => void) => {
        acquired(!error);
        if (client) instrumentClient(client, telemetry);
        runWithPerformanceTrace(trace, () =>
          (callback as (...values: unknown[]) => unknown)(error, client, release),
        );
      };
      try {
        return originalConnect(...args);
      } catch (error) {
        acquired(false);
        throw error;
      }
    }
    try {
      return Promise.resolve(originalConnect(...args)).then(
        (client) => {
          acquired(true);
          return instrumentClient(client as PoolClient, telemetry);
        },
        (error) => {
          acquired(false);
          throw error;
        },
      );
    } catch (error) {
      acquired(false);
      throw error;
    }
  }) as Pool['connect'];
  return pool;
}

function parsePostgresUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('DB_CONFIG_INVALID');
  }
  if (
    !['postgres:', 'postgresql:'].includes(parsed.protocol) ||
    !parsed.hostname ||
    !parsed.pathname.slice(1)
  )
    throw new Error('DB_CONFIG_INVALID');
  if (!parsed.username || !parsed.password) throw new Error('DB_CONFIG_INVALID');
  return parsed;
}

export function databaseTarget(url: string, appEnv: RuntimeAppEnv): DatabaseTarget {
  const parsed = parsePostgresUrl(url);
  const isLocal = localHosts.has(parsed.hostname);
  if (appEnv === 'production' && isLocal) throw new Error('DB_CONFIG_INVALID');
  if (appEnv !== 'production' && !isLocal) throw new Error('DB_CONFIG_INVALID');
  const sslMode = isLocal ? 'disable' : 'require';
  const requestedSsl = parsed.searchParams.get('sslmode')?.toLowerCase();
  if (!isLocal && requestedSsl && !['require', 'verify-ca', 'verify-full'].includes(requestedSsl))
    throw new Error('DB_CONFIG_INVALID');
  return {
    kind: isLocal ? 'local_docker' : 'supabase_postgres',
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 5432,
    database: decodeURIComponent(parsed.pathname.slice(1)),
    sslMode,
  };
}

export function runtimeDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const url = env.DATABASE_URL?.trim();
  if (!url) throw new Error('DB_CONFIG_INVALID');
  const appEnv = (env.APP_ENV || 'development') as RuntimeAppEnv;
  if (!['development', 'test', 'production'].includes(appEnv)) throw new Error('DB_CONFIG_INVALID');
  databaseTarget(url, appEnv);
  return url;
}

export function describeDatabase(url: string, appEnv: RuntimeAppEnv): DatabaseTarget {
  return databaseTarget(url, appEnv);
}

export function createRuntimePool(
  env: NodeJS.ProcessEnv = process.env,
  extra: PoolConfig = {},
  telemetryService?: DatabaseService,
): Pool {
  const url = runtimeDatabaseUrl(env);
  const target = databaseTarget(url, (env.APP_ENV || 'development') as RuntimeAppEnv);
  return instrumentPool(
    new Pool({
      ...extra,
      connectionString: url,
      max: extra.max ?? 8,
      connectionTimeoutMillis: extra.connectionTimeoutMillis ?? 3000,
      idleTimeoutMillis: extra.idleTimeoutMillis ?? 30000,
      query_timeout: extra.query_timeout ?? 10000,
      statement_timeout: extra.statement_timeout ?? 10000,
      ...(target.sslMode === 'require' ? { ssl: { rejectUnauthorized: true } } : {}),
    }),
    telemetryService,
  );
}

export function localDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  // Runtime, migrations and the local smoke environment share one explicit
  // DATABASE_URL. TEST_DATABASE_URL is an optional isolated override for
  // integration tests; LOCAL_DATABASE_URL is intentionally unsupported so a
  // stale variable cannot silently select a different database.
  const url = env.TEST_DATABASE_URL || env.DATABASE_URL;
  if (!url)
    throw new Error(
      'DATABASE_URL (or TEST_DATABASE_URL for an isolated test database) is required',
    );
  const parsed = parsePostgresUrl(url);
  const localLoopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
  const containerHosts = new Set(['postgres', 'db', 'database']);
  const allowContainerHost = env.LOCAL_DATABASE_ALLOW_NONLOOPBACK === 'true';
  const validHost =
    localLoopbackHosts.has(parsed.hostname) ||
    (allowContainerHost && containerHosts.has(parsed.hostname));
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol) || !validHost)
    throw new Error('Refusing non-local PostgreSQL target');
  return url;
}

export function createLocalPool(
  env: NodeJS.ProcessEnv = process.env,
  extra: PoolConfig = {},
): Pool {
  return instrumentPool(new Pool({ ...extra, connectionString: localDatabaseUrl(env), max: 8 }));
}
export async function one<T extends QueryResultRow>(
  pool: Pool,
  text: string,
  values: unknown[] = [],
): Promise<T | null> {
  const result = await pool.query<T>(text, values);
  return result.rows[0] ?? null;
}
