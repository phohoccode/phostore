import test from 'node:test';
import assert from 'node:assert/strict';
import { localDatabaseUrl } from './pool.js';
import { retryBackoffMs } from './queue.js';

test('local DB guard never falls back to production DATABASE_URL', () => {
  assert.throws(
    () =>
      localDatabaseUrl({
        DATABASE_URL: 'postgresql://user:password@remote.example.com/production',
      }),
    /refusing DATABASE_URL/,
  );
  assert.throws(
    () =>
      localDatabaseUrl({
        LOCAL_DATABASE_URL: 'postgresql://user:password@remote.example.com/production',
      }),
    /Refusing non-local/,
  );
  assert.equal(
    localDatabaseUrl({ LOCAL_DATABASE_URL: 'postgresql://user:password@127.0.0.1:54329/dev' }),
    'postgresql://user:password@127.0.0.1:54329/dev',
  );
  assert.equal(
    localDatabaseUrl({
      TEST_DATABASE_URL: '',
      LOCAL_DATABASE_URL: 'postgresql://user:password@127.0.0.1:54329/dev',
    }),
    'postgresql://user:password@127.0.0.1:54329/dev',
  );
  assert.throws(
    () => localDatabaseUrl({ LOCAL_DATABASE_URL: 'postgresql://user:password@postgres:5432/dev' }),
    /Refusing non-local/,
  );
  assert.equal(
    localDatabaseUrl({
      LOCAL_DATABASE_URL: 'postgresql://user:password@postgres:5432/dev',
      LOCAL_DATABASE_ALLOW_NONLOOPBACK: 'true',
    }),
    'postgresql://user:password@postgres:5432/dev',
  );
});
test('retry backoff is bounded and attempts validated', () => {
  assert.equal(retryBackoffMs(0), 1000);
  assert.equal(retryBackoffMs(50), 60000);
  assert.throws(() => retryBackoffMs(-1));
});
