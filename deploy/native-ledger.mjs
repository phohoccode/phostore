import { createHash } from 'node:crypto';

// Review evidence only, not an SQL parser or adoption authorization. Compare
// bytes sequentially while allowing Supabase's statement boundary framing.
// Never normalize literals, comments, identifiers or internal whitespace.
export function compareNativeStatementBytes(source, statements) {
  if (
    typeof source !== 'string' ||
    !Array.isArray(statements) ||
    !statements.length ||
    statements.some((value) => typeof value !== 'string')
  )
    return false;
  const trimBoundary = (value) => value.replace(/^[ \t\r\n\f]+|[ \t\r\n\f]+$/g, '');
  let remaining = source;
  for (const value of statements) {
    const statement = trimBoundary(value);
    remaining = remaining.replace(/^[ \t\r\n\f]+/, '');
    if (!statement || !remaining.startsWith(statement)) return false;
    remaining = remaining.slice(statement.length).replace(/^[ \t\r\n\f]+/, '');
    if (!remaining.startsWith(';')) return false;
    remaining = remaining.slice(1);
  }
  return trimBoundary(remaining) === '';
}

/** Read-only validation. Version labels alone never certify applied SQL. */
export function verifyNativeLedger(native, expected) {
  if (!native.length || native.length > expected.length)
    throw new Error('LEDGER_MIGRATION_SET_MISMATCH');
  let size = 0;
  for (const [index, row] of native.entries()) {
    const file = expected[index];
    if (`${String(row.version).padStart(4, '0')}_${row.name}.sql` !== file.version)
      throw new Error('LEDGER_MIGRATION_SET_MISMATCH');
    const statements =
      Array.isArray(row.statements) && row.statements.every((value) => typeof value === 'string')
        ? row.statements
        : undefined;
    size += statements?.reduce((total, value) => total + value.length, 0) ?? 0;
    if (size > 10000000) throw new Error('LEDGER_NATIVE_STATEMENT_LIMIT');
    const nativeHash =
      typeof row.hash === 'string' && /^[a-f0-9]{64}$/.test(row.hash) ? row.hash : undefined;
    const statementHash = statements
      ? createHash('sha256').update(statements.join('\n')).digest('hex')
      : undefined;
    if (!nativeHash && !statementHash) throw new Error('LEDGER_NATIVE_CHECKSUM_UNAVAILABLE');
    // Supabase stores statements without separators/outer whitespace. Accept
    // that framing only when every internal byte matches the actual source
    // and the source itself hashes to the manifest checksum being recorded.
    const exactStatementEvidence =
      typeof file.sql === 'string' &&
      createHash('sha256').update(file.sql).digest('hex') === file.checksum &&
      compareNativeStatementBytes(file.sql, statements);
    if (nativeHash !== file.checksum && statementHash !== file.checksum && !exactStatementEvidence)
      throw new Error('LEDGER_NATIVE_CHECKSUM_MISMATCH');
  }
  // Only the verified applied prefix is adoptable. Later source migrations stay
  // pending; their mere presence in this checkout is not application evidence.
  return expected.slice(0, native.length);
}

export async function adoptNativeLedger(client, expected, { apply = false, database } = {}) {
  await client.query(apply ? 'BEGIN' : 'BEGIN READ ONLY');
  try {
    await client.query("SET LOCAL statement_timeout='30000ms'");
    await client.query("SET LOCAL lock_timeout='5000ms'");
    if (apply) {
      // Same lock as the managed migration runner. Inspect only after acquiring
      // it; a prior read-only plan must never authorize stale evidence.
      await client.query('SELECT pg_advisory_xact_lock(73100001)');
      // Supabase's own tools need not use our advisory lock. Block concurrent
      // native-history INSERT/UPDATE/DELETE until adoption commits/rolls back.
      await client.query('LOCK TABLE supabase_migrations.schema_migrations IN SHARE MODE');
    }
    const identity = (
      await client.query(
        `SELECT current_database() AS database,current_schema() AS schema,
                (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls`,
      )
    ).rows[0];
    if (identity.database !== database || identity.schema !== 'public' || !identity.tls)
      throw new Error('LEDGER_DB_IDENTITY_OR_TLS_FAILED');
    const columns = (
      await client.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema='supabase_migrations' AND table_name='schema_migrations' AND column_name IN ('hash','statements') ORDER BY column_name`,
      )
    ).rows.map((row) => row.column_name);
    const hasHash = columns.includes('hash');
    const hasStatements = columns.includes('statements');
    if (!hasHash && !hasStatements) throw new Error('LEDGER_NATIVE_CHECKSUM_UNAVAILABLE');
    const native = (
      await client.query(
        `SELECT version,name${hasHash ? ',hash' : ''}${hasStatements ? ',statements' : ''} FROM supabase_migrations.schema_migrations ORDER BY version`,
      )
    ).rows;
    const verified = verifyNativeLedger(native, expected);
    const current = (
      await client.query("SELECT to_regclass('public.schema_migrations') AS relation")
    ).rows[0]?.relation;
    let count = verified.length;
    let status = apply ? 'adopted' : 'ready_to_adopt';
    if (current) {
      const rows = (
        await client.query('SELECT version,checksum FROM public.schema_migrations ORDER BY version')
      ).rows;
      if (
        rows.length < verified.length ||
        rows.length > expected.length ||
        rows.some(
          (row, index) =>
            row.version !== expected[index].version || row.checksum !== expected[index].checksum,
        )
      )
        throw new Error('LEDGER_ALREADY_EXISTS_MISMATCH');
      count = rows.length;
      status = 'already_synced';
    } else if (apply) {
      await client.query(
        'CREATE TABLE public.schema_migrations(version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())',
      );
      for (const row of verified)
        await client.query('INSERT INTO public.schema_migrations(version,checksum) VALUES($1,$2)', [
          row.version,
          row.checksum,
        ]);
    }
    await client.query(apply ? 'COMMIT' : 'ROLLBACK');
    return {
      status,
      count,
      pending: expected.slice(count).map((row) => row.version),
      native: 'supabase_migrations.schema_migrations',
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}
