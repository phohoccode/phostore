import test, { before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from '@sumistore/database';
import { CatalogRepository, CatalogSync } from '@sumistore/catalog';
import { LiveCatalogSource, SumistoreClient, type FetchLike } from '@sumistore/sumistore';
import { createApi } from './server.js';

let db: Awaited<ReturnType<typeof isolatedTestDatabase>>;
before(async () => { db = await isolatedTestDatabase(); });
beforeEach(async () => {
  await db.pool.query('DELETE FROM supplier_balance_snapshots');
  await db.pool.query('DELETE FROM catalog_sync_runs');
});
after(async () => { await db?.close(); });
const envelope = (balance: unknown = 0, currency = 'VND') => ({
  success: true, code: 'PARTNER_BALANCE_OK', data: { balance, currency },
});
const repository = () => new CatalogRepository(db.pool, {
  minMarginBps: 1000, maxAgeSeconds: 300, lowBalanceVnd: 100000,
});
function runtime(transport: FetchLike, timeoutMs = 100) {
  const client = new SumistoreClient({
    liveReadOnly: true, apiKey: 'PRIVATE_SYNTHETIC_KEY', fetchImpl: transport,
    minIntervalMs: 0, maxRetries: 0, timeoutMs,
  });
  const sync = new CatalogSync(db.pool, new LiveCatalogSource(client), {
    batchSize: 100, maxPages: 10, timeoutMs: 1000, lowBalanceVnd: 100000, maxMissingBps: 2000,
  }, true);
  const app = createApi({
    catalog: { repository: repository(), sync },
    verifyAdmin: async request => request.headers.authorization === 'Bearer test-owner'
      ? { subject: 'test-owner', role: 'owner' }
      : request.headers.authorization === 'Bearer test-admin'
        ? { subject: 'test-admin', role: 'admin' }
        : request.headers.authorization === 'Bearer test-forbidden' ? { denied: 'FORBIDDEN' } : null,
  });
  return { app, sync };
}
const refresh = (app: ReturnType<typeof createApi>, token = 'test-owner') => app.inject({
  method: 'POST', url: '/admin/supplier/wallet/refresh',
  headers: { authorization: `Bearer ${token}`, 'x-request-id': 'p13-wallet-test-request' }, payload: {},
});
const expireCooldown = () => db.pool.query(
  "UPDATE catalog_sync_runs SET started_at=clock_timestamp()-interval '11 seconds' WHERE kind='BALANCE'",
);

test('zero and positive provider balances survive HTTP → validation → atomic snapshot → DTO → reload', async () => {
  let amount = 0, calls = 0;
  const { app, sync } = runtime(async (input, init) => {
    calls++;
    assert.equal(new URL(input).pathname, '/api/partner/v1/balance');
    assert.equal(new URL(input).origin, 'https://sumistore.me');
    assert.equal(init?.method, 'GET');
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('X-Partner-API-Key'), 'PRIVATE_SYNTHETIC_KEY');
    assert.equal(headers.get('X-Tele-API-ID'), null);
    assert.equal(headers.get('authorization'), null);
    return Response.json({ ...envelope(amount), data: { balance: amount, currency: 'VND', username: 'PRIVATE_IDENTITY' } });
  });
  try {
    const initial = await app.inject({ method: 'GET', url: '/admin/supplier/wallet', headers: { authorization: 'Bearer test-owner' } });
    assert.equal(initial.json().data.supplierBalanceVnd, null);
    assert.equal(initial.json().data.isLowBalance, null);
    assert.equal(initial.json().data.configured, true);
    assert.equal(calls, 0);
    for (amount of [0, 150000]) {
      await expireCooldown();
      const response = await refresh(app, amount === 0 ? 'test-owner' : 'test-admin');
      assert.equal(response.statusCode, 200);
      assert.equal(response.headers['cache-control'], 'no-store');
      const dto = response.json().data;
      assert.equal(dto.supplierBalanceVnd, amount);
      assert.ok(Number.isFinite(Date.parse(dto.supplierBalanceCheckedAt)));
      assert.equal(dto.isLowBalance, amount < 100000);
      assert.equal(dto.freshness, 'FRESH');
      assert.equal(dto.lastErrorCode, null);
      assert.ok(dto.lastAttemptAt);
      assert.ok(Date.parse(dto.refreshAvailableAt) > Date.parse(dto.lastAttemptAt));
      assert.deepEqual(dto.recentTransactions, []);
      assert.doesNotMatch(response.body, /PRIVATE_|apiKey|telegram_id|username/);
      const read = await app.inject({ method: 'GET', url: '/admin/supplier/wallet', headers: { authorization: 'Bearer test-owner' } });
      assert.deepEqual(read.json().data, dto);
    }
    assert.equal(calls, 2);
    const records = await db.pool.query("SELECT s.source,r.status,r.actor_subject FROM supplier_balance_snapshots s JOIN catalog_sync_runs r ON r.id=s.sync_run_id ORDER BY s.checked_at");
    assert.deepEqual(records.rows.map(r => r.status), ['SUCCEEDED', 'SUCCEEDED']);
    assert.deepEqual(records.rows.map(r => r.actor_subject), ['test-owner', 'test-admin']);
    assert.ok(records.rows.every(r => r.source === 'SUMISTORE'));
    assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE action='CATALOG_SYNC_REQUESTED' AND actor_subject IN ('test-owner','test-admin')")).rows[0].n, 2);
    await db.pool.query("UPDATE supplier_balance_snapshots SET checked_at=now()-interval '10 minutes'");
    assert.equal((await repository().wallet()).freshness, 'STALE');
  } finally { await app.close(); await sync.close(); }
});

test('invalid envelopes, money and HTTP/timeout failures never create a snapshot or become zero', async () => {
  const badBodies: unknown[] = [
    null, {}, { success: true, code: 'PARTNER_BALANCE_OK' },
    { ...envelope(), success: false }, { ...envelope(), code: 'OTHER_CODE' },
    envelope(null), envelope('0'), envelope('150.000'), envelope(-1), envelope(1.5),
    envelope(Number.MAX_SAFE_INTEGER + 1), envelope(0, 'USD'), envelope(NaN),
  ];
  const cases: Array<{ code: string; response?: () => Response; timeout?: boolean }> = [
    ...badBodies.map(body => ({ code: 'SUPPLIER_INVALID_SCHEMA', response: () => Response.json(body) })),
    { code: 'SUPPLIER_INVALID_JSON', response: () => new Response('PRIVATE_INVALID_JSON') },
    ...[401, 403, 429, 500].map(status => ({ code: status === 401 ? 'SUPPLIER_UNAUTHORIZED' : `SUPPLIER_HTTP_${status}`, response: () => new Response('PRIVATE_UPSTREAM_ERROR', { status }) })),
    { code: 'SUPPLIER_TIMEOUT', timeout: true },
  ];
  for (const entry of cases) {
    await expireCooldown();
    let calls = 0;
    const { app, sync } = runtime(async (_input, init) => {
      calls++;
      if (entry.timeout) return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('PRIVATE_TIMEOUT', 'AbortError')), { once: true });
      });
      return entry.response!();
    }, 10);
    try {
      const response = await refresh(app);
      assert.equal(response.statusCode, entry.timeout ? 504 : 502);
      assert.equal(response.json().error.code, entry.code);
      assert.equal(response.json().requestId, 'p13-wallet-test-request');
      assert.doesNotMatch(response.body, /PRIVATE_/);
      const dto = await repository().wallet();
      assert.equal(dto.supplierBalanceVnd, null);
      assert.equal(dto.supplierBalanceCheckedAt, null);
      assert.equal(dto.isLowBalance, null);
      assert.equal(dto.freshness, 'UNKNOWN');
      assert.equal(dto.lastErrorCode, entry.code);
      assert.equal(calls, 1);
    } finally { await app.close(); await sync.close(); }
  }
  assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM supplier_balance_snapshots')).rows[0].n, 0);
});

test('failure retains last verified zero and timestamp and marks it stale; success clears error', async () => {
  let fail = false;
  const { app, sync } = runtime(async () => fail ? new Response('', { status: 500 }) : Response.json(envelope()));
  try {
    const verified = (await refresh(app)).json().data;
    await expireCooldown();
    fail = true;
    assert.equal((await refresh(app)).statusCode, 502);
    const dto = await repository().wallet();
    assert.equal(dto.supplierBalanceVnd, 0);
    assert.equal(dto.supplierBalanceCheckedAt, verified.supplierBalanceCheckedAt);
    assert.equal(dto.isLowBalance, true);
    assert.equal(dto.freshness, 'STALE');
    assert.equal(dto.lastErrorCode, 'SUPPLIER_HTTP_500');
    await expireCooldown();
    fail = false;
    assert.equal((await refresh(app)).json().data.lastErrorCode, null);
  } finally { await app.close(); await sync.close(); }
});

test('concurrent API processes and rapid repeats dispatch at most one balance GET', async () => {
  let resolve!: (value: Response) => void, entered!: () => void, calls = 0;
  const started = new Promise<void>(r => { entered = r; });
  const transport: FetchLike = async () => {
    calls++; entered(); return new Promise<Response>(r => { resolve = r; });
  };
  const a = runtime(transport, 1000), b = runtime(transport, 1000);
  try {
    const first = refresh(a.app);
    await started;
    const second = await refresh(b.app);
    assert.equal(second.statusCode, 409);
    assert.equal(second.json().error.code, 'SYNC_ALREADY_RUNNING');
    resolve(Response.json(envelope()));
    assert.equal((await first).statusCode, 200);
    const repeated = await refresh(b.app);
    assert.equal(repeated.statusCode, 429);
    assert.equal(repeated.json().error.code, 'WALLET_REFRESH_RATE_LIMITED');
    assert.equal(calls, 1);
  } finally { await a.app.close(); await b.app.close(); await a.sync.close(); await b.sync.close(); }
});

test('anonymous and forbidden roles cannot refresh; missing supplier capability fails closed', async () => {
  let calls = 0;
  const { app, sync } = runtime(async () => { calls++; return Response.json(envelope()); });
  const unavailable = createApi({ catalog: { repository: repository() }, verifyAdmin: async () => ({ subject: 'test-owner', role: 'owner' }) });
  try {
    assert.equal((await refresh(app, 'anonymous')).statusCode, 401);
    assert.equal((await refresh(app, 'test-forbidden')).statusCode, 403);
    const response = await refresh(unavailable);
    assert.equal(response.statusCode, 503);
    assert.equal(response.json().error.code, 'SUPPLIER_CONFIG_OR_CONSENT_MISSING');
    assert.equal(calls, 0);
  } finally { await app.close(); await unavailable.close(); await sync.close(); }
});
