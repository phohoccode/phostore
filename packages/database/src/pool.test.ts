import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseTarget, localDatabaseUrl, runtimeDatabaseUrl } from './pool.js';
import { retryBackoffMs } from './queue.js';

test('local DB guard accepts the explicit local DATABASE_URL and rejects remote targets', () => {
  assert.throws(
    () =>
      localDatabaseUrl({
        DATABASE_URL: 'postgresql://user:password@remote.example.com/production',
      }),
    /Refusing non-local/,
  );
  assert.throws(
    () =>
      localDatabaseUrl({
        LOCAL_DATABASE_URL: 'postgresql://user:password@remote.example.com/production',
      }),
    /DATABASE_URL/,
  );
  assert.equal(
    localDatabaseUrl({ DATABASE_URL: 'postgresql://user:password@127.0.0.1:54329/dev' }),
    'postgresql://user:password@127.0.0.1:54329/dev',
  );
  assert.equal(
    localDatabaseUrl({
      TEST_DATABASE_URL: '',
      DATABASE_URL: 'postgresql://user:password@127.0.0.1:54329/dev',
    }),
    'postgresql://user:password@127.0.0.1:54329/dev',
  );
  assert.throws(
    () => localDatabaseUrl({ DATABASE_URL: 'postgresql://user:password@postgres:5432/dev' }),
    /Refusing non-local/,
  );
  assert.equal(
    localDatabaseUrl({
      DATABASE_URL: 'postgresql://user:password@postgres:5432/dev',
      LOCAL_DATABASE_ALLOW_NONLOOPBACK: 'true',
    }),
    'postgresql://user:password@postgres:5432/dev',
  );
  assert.throws(
    () => localDatabaseUrl({ DATABASE_URL: 'not-a-database-url-with-secret' }),
    /DB_CONFIG_INVALID/,
  );
  assert.throws(
    () => localDatabaseUrl({ LOCAL_DATABASE_URL: 'postgresql://user:password@127.0.0.1/dev' }),
    /DATABASE_URL/,
  );
});
test('retry backoff is bounded and attempts validated', () => {
  assert.equal(retryBackoffMs(0), 1000);
  assert.equal(retryBackoffMs(50), 60000);
  assert.throws(() => retryBackoffMs(-1));
});

test('runtime always uses DATABASE_URL and never local/test overrides', () => {
  assert.equal(
    runtimeDatabaseUrl({
      APP_ENV: 'development',
      DATABASE_URL: 'postgresql://user:password@127.0.0.1:54329/runtime',
      LOCAL_DATABASE_URL: 'postgresql://user:password@127.0.0.1:54329/other',
      TEST_DATABASE_URL: 'postgresql://user:password@127.0.0.1:54329/test',
    }),
    'postgresql://user:password@127.0.0.1:54329/runtime',
  );
  assert.throws(() => runtimeDatabaseUrl({ APP_ENV: 'development' }), /DB_CONFIG_INVALID/);
});

test('runtime environment guard rejects the wrong database target and remote TLS disable', () => {
  assert.throws(
    () => databaseTarget('postgresql://user:password@pooler.supabase.com:5432/prod', 'development'),
    /DB_CONFIG_INVALID/,
  );
  assert.throws(
    () => databaseTarget('postgresql://user:password@127.0.0.1:54329/prod', 'production'),
    /DB_CONFIG_INVALID/,
  );
  assert.throws(
    () => databaseTarget('postgresql://user:password@host.docker.internal:5432/prod', 'production'),
    /DB_CONFIG_INVALID/,
  );
  assert.throws(
    () =>
      databaseTarget(
        'postgresql://user:password@pooler.supabase.com:5432/prod?sslmode=disable',
        'production',
      ),
    /DB_CONFIG_INVALID/,
  );
  assert.throws(
    () =>
      databaseTarget(
        'postgresql://user:password@pooler.supabase.com:5432/prod?sslmode=prefer',
        'production',
      ),
    /DB_CONFIG_INVALID/,
  );
  assert.deepEqual(
    databaseTarget(
      'postgresql://user:password@pooler.supabase.com:5432/prod?sslmode=require',
      'production',
    ),
    {
      kind: 'supabase_postgres',
      host: 'pooler.supabase.com',
      port: 5432,
      database: 'prod',
      sslMode: 'require',
    },
  );
});
