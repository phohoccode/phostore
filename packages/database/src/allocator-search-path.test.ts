import test from 'node:test';
import assert from 'node:assert/strict';
import { isolatedTestDatabase } from './testing.js';

test('allocator resolves installed pgcrypto independently of the caller extension search path', async () => {
  const db = await isolatedTestDatabase();
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    // The isolated application schema contains tables/functions, not pgcrypto.
    await client.query(`SET LOCAL search_path TO ${db.schema}`);
    const codes = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const code = String(
        (await client.query("SELECT reserve_payos_order_code($1,'TEST') AS code", ['b'.repeat(64)]))
          .rows[0]!.code,
      );
      assert.ok(Number.isSafeInteger(Number(code)));
      assert.ok(Number(code) >= 1_000_000_000_000 && Number(code) < 9_000_000_000_000_000);
      assert.ok(!codes.has(code));
      codes.add(code);
    }
    await assert.rejects(
      client.query("SELECT reserve_payos_order_code($1,'TEST')", ['c'.repeat(64)]),
      /PAYOS_MERCHANT_AUTHORITY_MISMATCH/,
    );
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await db.close();
  }
});
