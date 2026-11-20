import test from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from '@sumistore/database';
import { localDatabaseUrl, createLocalPool } from '@sumistore/database/pool';
import { DatabaseService } from '../dist/common/database/database.service.js';
import { createApiV2 } from '../dist/bootstrap.js';
import { parseApiV2Config } from '../dist/common/config/config.js';

test('readiness queries real isolated PostgreSQL, stays read-only and closes its singleton pool', async (t) => {
  const db = await isolatedTestDatabase();
  t.after(() => db.close());
  const connection = new URL(localDatabaseUrl());
  connection.searchParams.set('options', `-c search_path=${db.schema},public`);
  const env = { APP_ENV: 'test', DATABASE_URL: connection.toString(), API_V2_LOG_LEVEL: 'silent' };
  const { app } = await createApiV2(env);
  t.after(() => app.close());
  const database = app.get(DatabaseService);
  assert.equal((await app.inject({ url: '/api/v2/health' })).statusCode, 200);
  assert.equal(database.pool.totalCount, 0, 'health never connects to DB');
  const responses = await Promise.all(
    Array.from({ length: 8 }, () => app.inject({ url: '/api/v2/ready' })),
  );
  for (const response of responses) {
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().data.status, 'ready');
  }
  assert.equal(database.pool.totalCount, 1, 'single-flight readiness shares one pool client');
  const session = await database.pool.query(
    "SELECT current_setting('default_transaction_read_only') AS ro,current_setting('application_name') AS app",
  );
  assert.equal(session.rows[0].ro, 'on');
  assert.equal(session.rows[0].app, 'phostore-api-v2');
  const before = (await db.pool.query('SELECT count(*)::int AS n FROM customers')).rows[0].n;
  await assert.rejects(
    database.pool.query('DELETE FROM customers'),
    (error) => error.code === '25006',
  );
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM customers')).rows[0].n, before);
  await app.close();
  assert.equal(database.pool.ended, true);
  await assert.rejects(database.check());
  const legacy = createLocalPool();
  t.after(() => legacy.end());
  assert.equal(
    (await legacy.query('SHOW default_transaction_read_only')).rows[0]
      .default_transaction_read_only,
    'off',
    'V2 did not change V1 DB defaults',
  );
});

test('unreachable DB gives safe 503 and does not break health or shutdown', async (t) => {
  const base = new URL(localDatabaseUrl());
  base.port = '1';
  const { app } = await createApiV2({
    APP_ENV: 'test',
    DATABASE_URL: base.toString(),
    API_V2_LOG_LEVEL: 'silent',
    API_V2_DB_TIMEOUT_MS: '100',
  });
  t.after(() => app.close());
  const result = await app.inject({ url: '/api/v2/ready' });
  assert.equal(result.statusCode, 503);
  assert.doesNotMatch(result.body, /postgres|password|localhost|ECONN|5432|127\.0\.0\.1/);
  assert.equal((await app.inject({ url: '/api/v2/health' })).statusCode, 200);
  const service = new DatabaseService(parseApiV2Config({ APP_ENV: 'test' }));
  await assert.rejects(service.check());
  await service.onApplicationShutdown();
});
