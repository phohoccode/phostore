import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isolatedTestDatabase } from './testing.js';

test('navigation hardening migration preserves data and denies public access to all three tables', async () => {
  const db = await isolatedTestDatabase({
    throughMigration: '0066_catalog_projection_read_plan.sql',
  });
  try {
    await db.pool.query(
      "INSERT INTO telegram_navigation_sessions(chat_id,owner_telegram_id,message_id,message_kind) VALUES('101','101',1,'TEXT')",
    );
    const sql = await readFile(
      new URL('../../../supabase/migrations/0067_navigation_security.sql', import.meta.url),
      'utf8',
    );
    await db.pool.query(sql);
    const rows = await db.pool.query(
      `SELECT c.relname,c.relrowsecurity,coalesce((SELECT bool_or(a.privilege_type IN ('SELECT','INSERT','UPDATE','DELETE')) FROM aclexplode(c.relacl) a WHERE a.grantee=0 OR a.grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('anon','authenticated'))),false) AS browser_grant FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=$1 AND c.relname=ANY($2::text[])`,
      [
        db.schema,
        [
          'telegram_navigation_sessions',
          'telegram_navigation_messages',
          'telegram_navigation_updates',
        ],
      ],
    );
    assert.equal(rows.rowCount, 3);
    for (const row of rows.rows) {
      assert.equal(row.relrowsecurity, true, row.relname);
      assert.equal(row.browser_grant, false, row.relname);
    }
    assert.equal(
      (await db.pool.query('SELECT count(*)::int AS count FROM telegram_navigation_sessions'))
        .rows[0].count,
      1,
    );
    await db.pool.query(sql); // safe to retry
  } finally {
    await db.close();
  }
});
