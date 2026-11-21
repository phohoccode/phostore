import test from 'node:test';
import assert from 'node:assert/strict';
import type { Context } from 'grammy';
import type { CustomerReadRepository } from '@sumistore/customer';
import { NavigationLifecycle, messageIdOf } from './navigation.js';
import { render } from './bot-render.js';
import * as ui from './presenters.js';

function context(chat = 101) {
  const deleted: number[] = [];
  const ctx = {
    chat: { id: chat, type: 'private' },
    from: { id: chat, is_bot: false },
    api: {
      deleteMessage: async (_chat: number, message: number) => {
        deleted.push(message);
        return true;
      },
    },
  } as unknown as Context;
  return { ctx, deleted };
}

test('navigation persists one active anchor and deletes only the previous tracked ID', async () => {
  const rows = new Map<
    string,
    {
      messageId: number;
      messageKind: 'TEXT' | 'REPLY_HOME';
      version: number;
      active?: boolean;
      screenKind?: string;
    }
  >();
  const repository = {
    navigationSession: async (_owner: string, chat: string) => rows.get(chat) ?? null,
    saveNavigationSession: async (
      _owner: string,
      chat: string,
      messageId: number,
      messageKind: 'TEXT' | 'REPLY_HOME',
    ) => {
      const previous = rows.get(chat);
      rows.set(chat, { messageId, messageKind, version: (previous?.version ?? 0) + 1 });
    },
    clearNavigationSession: async (_owner: string, chat: string, messageId?: number) => {
      if (!messageId || rows.get(chat)?.messageId === messageId) rows.delete(chat);
    },
  };
  const { ctx, deleted } = context();
  const navigation = new NavigationLifecycle(repository as unknown as CustomerReadRepository);
  await navigation.replace(ctx, 11, 'TEXT');
  await navigation.replace(ctx, 12, 'TEXT');
  assert.deepEqual(deleted, [11]);
  assert.deepEqual(await navigation.active(ctx), {
    loaded: true,
    messageId: 12,
    messageKind: 'TEXT',
    version: 2,
    active: true,
    screenKind: 'NOTICE',
    keyboardInstalled: false,
  });
  assert.deepEqual(rows.get('101')?.messageId, 12);
});

test('navigation reloads after restart and retire detaches before deleting', async () => {
  const rows = new Map<
    string,
    {
      messageId: number;
      messageKind: 'TEXT' | 'REPLY_HOME';
      version: number;
      active?: boolean;
      screenKind?: string;
    }
  >([
    [
      '202',
      {
        messageId: 77,
        messageKind: 'TEXT',
        version: 4,
        active: true,
        screenKind: 'CATEGORIES',
      },
    ],
  ]);
  const repository = {
    navigationSession: async (_owner: string, chat: string) => rows.get(chat) ?? null,
    clearNavigationSession: async (_owner: string, chat: string, id?: number) => {
      if (!id || rows.get(chat)?.messageId === id) rows.delete(chat);
    },
  };
  const { ctx, deleted } = context(202);
  const navigation = new NavigationLifecycle(repository as unknown as CustomerReadRepository);
  assert.equal((await navigation.active(ctx))?.messageId, 77);
  await navigation.retire(ctx, 77);
  assert.deepEqual(deleted, [77]);
  assert.equal(await navigation.active(ctx), null);
});

test('same-chat renders serialize while different chats remain independent', async () => {
  const navigation = new NavigationLifecycle();
  const first: string[] = [];
  const { ctx: one } = context(1);
  const { ctx: two } = context(2);
  const slow = navigation.serialize(one, async () => {
    first.push('one:start');
    await new Promise((resolve) => setTimeout(resolve, 15));
    first.push('one:end');
  });
  const queued = navigation.serialize(one, async () => first.push('one:queued'));
  const independent = navigation.serialize(two, async () => first.push('two'));
  await Promise.all([slow, queued, independent]);
  assert.deepEqual(first, ['one:start', 'two', 'one:end', 'one:queued']);
});

test('messageIdOf accepts Telegram message results and rejects payloads without a valid ID', () => {
  assert.equal(messageIdOf({ message_id: 9 }), 9);
  assert.equal(messageIdOf({ message_id: '10' }), 10);
  assert.equal(messageIdOf({ message_id: 0 }), undefined);
  assert.equal(messageIdOf({ text: 'secret' }), undefined);
});

test('unknown send timeout is not retried and does not delete the previous working navigation', async () => {
  const { ctx, deleted } = context();
  const navigation = new NavigationLifecycle();
  await navigation.replace(ctx, 10, 'TEXT');
  let sends = 0;
  await assert.rejects(
    render(ctx, ui.empty(), navigation, async () => {
      sends++;
      throw new Error('network timeout');
    }),
    /network timeout/,
  );
  assert.equal(sends, 1);
  assert.deepEqual(deleted, []);
  assert.equal((await navigation.active(ctx))!.messageId, 10);
});

test('delete failure is recorded and does not block the replacement anchor', async () => {
  const phases: string[] = [];
  const ctx = {
    chat: { id: 303, type: 'private' },
    from: { id: 303, is_bot: false },
    api: {
      deleteMessage: async () => {
        throw new Error('MESSAGE_NOT_FOUND');
      },
    },
  } as unknown as Context;
  const navigation = new NavigationLifecycle();
  await navigation.replace(ctx, 1, 'TEXT');
  await navigation.replace(ctx, 2, 'TEXT', (event, _duration, outcome) => {
    phases.push(`${event}:${outcome}`);
  });
  assert.deepEqual(phases, ['navigation.delete:failed']);
  assert.equal((await navigation.active(ctx))?.messageId, 2);
});
