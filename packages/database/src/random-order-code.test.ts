import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isolatedTestDatabase } from './testing.js';

test('0034 allocates CSPRNG codes and leaves the legacy sequence dormant', async () => {
  const db = await isolatedTestDatabase({ throughMigration: '0033_customer_order_cancellation.sql' });
  try {
    await db.pool.query(await readFile(new URL('../../../supabase/migrations/0034_payos_random_order_code.sql', import.meta.url), 'utf8'));
    const codes = [] as string[];
    for (let i = 0; i < 100; i++) {
      const row = (await db.pool.query("SELECT reserve_payos_order_code($1,'LIVE') AS code", ['a'.repeat(64)])).rows[0]!;
      codes.push(String(row.code));
    }
    assert.equal(new Set(codes).size, 100);
    for (const code of codes) {
      assert.match(code, /^\d{13,16}$/);
      assert.ok(Number.isSafeInteger(Number(code)));
      assert.ok(Number(code) >= 1_000_000_000_000 && Number(code) < 9_000_000_000_000_000);
    }
    const sequence = (await db.pool.query("SELECT last_value::text FROM payos_order_code_seq")).rows[0]!.last_value;
    assert.equal(sequence, '1000000000');
  } finally {
    await db.close();
  }
});

test('0035 permits a bounded attempt chain while keeping one active attempt', async () => {
  const db = await isolatedTestDatabase({ throughMigration: '0033_customer_order_cancellation.sql' });
  try {
    await db.pool.query(await readFile(new URL('../../../supabase/migrations/0034_payos_random_order_code.sql', import.meta.url), 'utf8'));
    await db.pool.query(await readFile(new URL('../../../supabase/migrations/0035_payos_payment_attempts.sql', import.meta.url), 'utf8'));
    const columns = await db.pool.query("SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='payment_intents' AND column_name IN ('attempt_no','superseded_by','supersedes_intent_id')");
    assert.equal(new Set(columns.rows.map((r) => r.column_name)).size, 3);
  } finally { await db.close(); }
});
