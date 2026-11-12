import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectMigrations } from '../../deploy/migrations.mjs';
import { databaseFingerprints, auditRuntimeDatabase } from '../../deploy/runtime-db-audit.mjs';
import { isolatedTestDatabase } from '../../packages/database/dist/index.js';
import {
  verifyNativeLedger,
  adoptNativeLedger,
  compareNativeStatementBytes,
} from '../../deploy/native-ledger.mjs';
import { createHash } from 'node:crypto';

test('native statement review permits boundary framing only and never normalizes SQL content', () => {
  const source = "BEGIN;\r\n SELECT 'a  b; c' AS value;\nCOMMIT;\n";
  const statements = ['BEGIN', "SELECT 'a  b; c' AS value", 'COMMIT'];
  assert.equal(compareNativeStatementBytes(source, statements), true);
  for (const changed of [
    ['BEGIN', "SELECT 'a b; c' AS value", 'COMMIT'],
    ['BEGIN', "SELECT 'a  b; c'  AS value", 'COMMIT'],
    ['BEGIN', "SELECT 'a  b; c' AS value"],
    [...statements, 'SELECT 2'],
    ['BEGIN', '', ...statements.slice(1)],
    ['COMMIT', ...statements.slice(0, 2)],
    undefined,
  ])
    assert.equal(compareNativeStatementBytes(source, changed), false);
  assert.equal(compareNativeStatementBytes(source + 'SELECT 2;', statements), false);
  assert.equal(compareNativeStatementBytes(source.replace('BEGIN;', 'BEGIN'), statements), false);
  const functionSql = "CREATE FUNCTION x() RETURNS text LANGUAGE sql AS $$ SELECT 'a; b' $$";
  assert.equal(compareNativeStatementBytes(functionSql + ';', [functionSql]), true);
  assert.equal(compareNativeStatementBytes('-- important\nSELECT 1;', ['SELECT 1']), false);
});

test('ledger adoption requires exact SQL evidence, matching names and complete ordered history', () => {
  const sql = 'BEGIN; SELECT 1; COMMIT;';
  const checksum = createHash('sha256').update(sql).digest('hex');
  const expected = [{ version: '0001_foundation.sql', checksum }];
  const row = { version: '0001', name: 'foundation', statements: [sql] };
  assert.doesNotThrow(() => verifyNativeLedger([row], expected));
  assert.throws(
    () => verifyNativeLedger([{ ...row, statements: ['SELECT 2;'] }], expected),
    /LEDGER_NATIVE_CHECKSUM_MISMATCH/,
  );
  assert.throws(
    () => verifyNativeLedger([{ ...row, statements: undefined }], expected),
    /LEDGER_NATIVE_CHECKSUM_UNAVAILABLE/,
  );
  assert.throws(
    () => verifyNativeLedger([{ ...row, name: 'different' }], expected),
    /LEDGER_MIGRATION_SET_MISMATCH/,
  );
  assert.throws(() => verifyNativeLedger([], expected), /LEDGER_MIGRATION_SET_MISMATCH/);
});

test('adoption recognizes Supabase framing only against checksum-verified exact source bytes', () => {
  const sql = "BEGIN;\r\nSELECT 'a  b; c' AS value;\nCOMMIT;\n";
  const expected = [
    {
      version: '0001_foundation.sql',
      checksum: createHash('sha256').update(sql).digest('hex'),
      sql,
    },
  ];
  const row = {
    version: '0001',
    name: 'foundation',
    statements: ['BEGIN', "SELECT 'a  b; c' AS value", 'COMMIT'],
  };
  assert.deepEqual(verifyNativeLedger([row], expected), expected);
  assert.throws(
    () => verifyNativeLedger([row], [{ ...expected[0], checksum: '0'.repeat(64) }]),
    /LEDGER_NATIVE_CHECKSUM_MISMATCH/,
  );
  assert.throws(
    () =>
      verifyNativeLedger(
        [{ ...row, statements: ['BEGIN', "SELECT 'a b; c' AS value", 'COMMIT'] }],
        expected,
      ),
    /LEDGER_NATIVE_CHECKSUM_MISMATCH/,
  );
});

function adoptionFixture() {
  const firstSql = 'BEGIN; SELECT 1; COMMIT;';
  const expected = [
    {
      version: '0001_foundation.sql',
      checksum: createHash('sha256').update(firstSql).digest('hex'),
    },
    { version: '0002_next.sql', checksum: createHash('sha256').update('SELECT 2;').digest('hex') },
  ];
  const fixture = {
    expected,
    native: [{ version: '0001', name: 'foundation', statements: [firstSql] }],
    current: undefined,
    queries: [],
    inserted: [],
    onLock: undefined,
    insertError: undefined,
    async query(sql, values) {
      fixture.queries.push(sql);
      if (sql.includes('LOCK TABLE')) fixture.onLock?.();
      if (sql.startsWith('SELECT current_database'))
        return { rows: [{ database: 'postgres', schema: 'public', tls: true }] };
      if (sql.includes('information_schema.columns'))
        return { rows: [{ column_name: 'statements' }] };
      if (sql.startsWith('SELECT version,name')) return { rows: fixture.native };
      if (sql.startsWith('SELECT to_regclass'))
        return { rows: [{ relation: fixture.current ? 'schema_migrations' : null }] };
      if (sql.startsWith('SELECT version,checksum')) return { rows: fixture.current };
      if (sql.startsWith('INSERT INTO')) {
        if (fixture.insertError) throw fixture.insertError;
        fixture.inserted.push(values);
      }
      return { rows: [] };
    },
  };
  return fixture;
}

test('verified native history may be a complete applied prefix; gaps and future rows are refused', () => {
  const { native, expected } = adoptionFixture();
  assert.deepEqual(verifyNativeLedger(native, expected), expected.slice(0, 1));
  assert.throws(
    () =>
      verifyNativeLedger([{ version: '0002', name: 'next', hash: expected[1].checksum }], expected),
    /LEDGER_MIGRATION_SET_MISMATCH/,
  );
  assert.throws(
    () => verifyNativeLedger([...native, ...native, ...native], expected),
    /LEDGER_MIGRATION_SET_MISMATCH/,
  );
});

test('native adoption plan is read-only and leaves later source migrations pending', async () => {
  const fixture = adoptionFixture();
  const result = await adoptNativeLedger(fixture, fixture.expected, { database: 'postgres' });
  assert.equal(result.status, 'ready_to_adopt');
  assert.equal(result.count, 1);
  assert.deepEqual(result.pending, ['0002_next.sql']);
  assert.equal(fixture.queries[0], 'BEGIN READ ONLY');
  assert.equal(fixture.queries.at(-1), 'ROLLBACK');
  assert.ok(
    fixture.queries.every((sql) => /^(BEGIN READ ONLY|SET LOCAL|SELECT|ROLLBACK)/.test(sql)),
  );
  assert.equal(fixture.inserted.length, 0);
});

test('native adoption validates under both locks and records only verified applied migrations', async () => {
  const fixture = adoptionFixture();
  const result = await adoptNativeLedger(fixture, fixture.expected, {
    apply: true,
    database: 'postgres',
  });
  assert.equal(result.status, 'adopted');
  assert.deepEqual(result.pending, ['0002_next.sql']);
  assert.deepEqual(fixture.inserted, [[fixture.expected[0].version, fixture.expected[0].checksum]]);
  const position = (prefix) => fixture.queries.findIndex((sql) => sql.startsWith(prefix));
  assert.ok(position('SELECT pg_advisory_xact_lock') < position('LOCK TABLE'));
  assert.ok(position('LOCK TABLE') < position('SELECT version,name'));
  assert.ok(position('SELECT version,name') < position('CREATE TABLE'));
  assert.equal(fixture.queries.at(-1), 'COMMIT');
});

test('native history changed before locking cannot pass adoption using a stale preflight', async () => {
  const fixture = adoptionFixture();
  // A separate read-only plan was valid, then another tool changes native SQL.
  await adoptNativeLedger(fixture, fixture.expected, { database: 'postgres' });
  fixture.queries.length = 0;
  fixture.onLock = () => {
    fixture.native[0].statements = ['SELECT 999;'];
  };
  await assert.rejects(
    adoptNativeLedger(fixture, fixture.expected, { apply: true, database: 'postgres' }),
    /LEDGER_NATIVE_CHECKSUM_MISMATCH/,
  );
  assert.ok(fixture.queries.every((sql) => !/^(CREATE|INSERT)/.test(sql)));
  assert.equal(fixture.queries.at(-1), 'ROLLBACK');
});

test('adoption preserves an already-valid app ledger and rejects checksum divergence', async () => {
  const fixture = adoptionFixture();
  fixture.current = fixture.expected;
  const result = await adoptNativeLedger(fixture, fixture.expected, {
    apply: true,
    database: 'postgres',
  });
  assert.equal(result.status, 'already_synced');
  assert.equal(result.count, 2);
  assert.deepEqual(result.pending, []);
  assert.equal(fixture.inserted.length, 0);
  fixture.current = [{ ...fixture.expected[0], checksum: 'changed' }];
  await assert.rejects(
    adoptNativeLedger(fixture, fixture.expected, { apply: true, database: 'postgres' }),
    /LEDGER_ALREADY_EXISTS_MISMATCH/,
  );
});

test('adoption rolls back insert failure and preserves the originating error', async () => {
  const fixture = adoptionFixture();
  fixture.insertError = new Error('fixture_insert_failure');
  const query = fixture.query;
  fixture.query = async (sql, values) => {
    if (sql === 'ROLLBACK') throw new Error('fixture_rollback_failure');
    return query(sql, values);
  };
  await assert.rejects(
    adoptNativeLedger(fixture, fixture.expected, { apply: true, database: 'postgres' }),
    (error) => error === fixture.insertError,
  );
  assert.ok(!fixture.queries.includes('COMMIT'));
});

test('runtime fingerprints compare endpoints across CA paths without exposing credentials', () => {
  const left = databaseFingerprints(
    'postgresql://fixture:PRIVATE_ONE@db.example:5432/postgres?sslrootcert=C%3A%2Fca.crt',
  );
  const right = databaseFingerprints(
    'postgresql://fixture:PRIVATE_TWO@db.example:5432/postgres?sslrootcert=%2Frun%2Fsecrets%2Fca.crt',
  );
  assert.equal(left.endpointFingerprint, right.endpointFingerprint);
  assert.notEqual(left.configuredTargetFingerprint, right.configuredTargetFingerprint);
  assert.doesNotMatch(JSON.stringify([left, right]), /PRIVATE_|postgresql:|db[.]example/);
  assert.notEqual(
    left.endpointFingerprint,
    databaseFingerprints('postgresql://other:secret@db.example:5432/postgres').endpointFingerprint,
  );
});

test('runtime DB audit verifies the actual isolated ledger without mutating rows/history', async () => {
  const db = await isolatedTestDatabase();
  try {
    const before = (
      await db.pool.query(
        'SELECT version,checksum,applied_at FROM schema_migrations ORDER BY version',
      )
    ).rows;
    const result = await auditRuntimeDatabase(db.pool, {
      service: 'api',
      dsn: 'postgresql://fixture:PRIVATE@localhost:54329/postgres',
      directory: new URL('../../supabase/migrations/', import.meta.url),
    });
    assert.equal(result.applicationLedger.count, before.length);
    assert.ok(
      result.applicationLedger.migrations.every((row) => row.checksumStatus === 'EXACT_MATCH'),
    );
    assert.equal(result.allocator[0].resolves_extension_schema, true);
    assert.equal(result.identity.schema, db.schema);
    assert.deepEqual(
      (
        await db.pool.query(
          'SELECT version,checksum,applied_at FROM schema_migrations ORDER BY version',
        )
      ).rows,
      before,
    );
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE|postgresql:|CREATE TABLE|INSERT INTO/);
  } finally {
    await db.close();
  }
});

test('migration planner refuses to treat native Supabase history as a fresh database', async () => {
  const seen = [];
  const client = {
    async query(sql) {
      seen.push(sql);
      if (sql.includes('supabase_migrations.schema_migrations'))
        return sql.includes('to_regclass')
          ? { rows: [{ present: true }] }
          : { rows: [{ version: '0031', name: 'catalog_sync_env_default' }] };
      if (sql.includes('to_regclass')) return { rows: [{ present: false }] };
      throw new Error('UNEXPECTED_QUERY');
    },
  };
  await assert.rejects(inspectMigrations(client), /MIGRATION_NATIVE_LEDGER_REVIEW_REQUIRED/);
  assert.ok(seen.every((sql) => /^SELECT /i.test(sql.trim())));
});

test('an empty application ledger cannot hide populated native migration history', async () => {
  const client = {
    async query(sql) {
      if (sql.includes('to_regclass($1)')) return { rows: [{ present: true }] };
      if (sql.startsWith('SELECT version,checksum')) return { rows: [] };
      if (sql.includes('supabase_migrations.schema_migrations'))
        return sql.includes('to_regclass')
          ? { rows: [{ present: true }] }
          : { rows: [{ version: '0031', name: 'catalog_sync_env_default' }] };
      return { rows: [{ present: true }] };
    },
  };
  await assert.rejects(inspectMigrations(client), /MIGRATION_NATIVE_LEDGER_REVIEW_REQUIRED/);
});
