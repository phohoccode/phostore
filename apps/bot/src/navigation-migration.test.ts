import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isolatedTestDatabase } from '@sumistore/database';
import { CustomerIdentity } from '@sumistore/customer';

test('navigation migration detaches legacy anchors and isolates owners/threads without losing metadata', async () => {
  const db = await isolatedTestDatabase({
    throughMigration: '0058_announcements_publish_invariant.sql',
  });
  try {
    await db.pool.query(
      "INSERT INTO telegram_navigation_sessions(chat_id,owner_telegram_id,message_id,message_kind,version) VALUES('101','101',9,'TEXT',3)",
    );
    await db.pool.query(
      await readFile(
        new URL(
          '../../../supabase/migrations/0059_telegram_navigation_lifecycle.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    );
    const identity = new CustomerIdentity(db.pool);
    const legacy = await identity.navigationSession('101', '101');
    assert.equal(legacy!.messageId, 9);
    assert.equal(legacy!.active, false);
    assert.equal(legacy!.screenKind, 'LEGACY');
    assert.equal(await identity.isNavigationMessage('101', '101', 0, 9), false);
    await identity.saveNavigationSession('101', '101', 10, 'TEXT', {
      screenKind: 'CATEGORIES',
      threadId: 0,
      keyboardInstalled: true,
    });
    await identity.saveNavigationSession('202', '101', 11, 'TEXT', {
      screenKind: 'PRODUCTS',
      threadId: 0,
      keyboardInstalled: false,
    });
    await identity.saveNavigationSession('101', '101', 12, 'TEXT', {
      screenKind: 'DETAIL',
      threadId: 7,
      keyboardInstalled: false,
    });
    assert.equal((await identity.navigationSession('101', '101'))!.messageId, 10);
    assert.equal((await identity.navigationSession('202', '101'))!.messageId, 11);
    assert.equal((await identity.navigationSession('101', '101', 7))!.messageId, 12);
    assert.equal(await identity.claimNavigationUpdate('101', '101', 0, 100), true);
    assert.equal(await identity.claimNavigationUpdate('101', '101', 0, 99), false);
    assert.equal(await identity.claimNavigationUpdate('101', '101', 7, 99), true);
    await identity.clearNavigationSession('101', '101', 10, 0, true);
    assert.equal(await identity.isNavigationMessage('101', '101', 0, 10), false);
    assert.equal((await identity.navigationSession('101', '101'))!.keyboardInstalled, true);
  } finally {
    await db.close();
  }
});
