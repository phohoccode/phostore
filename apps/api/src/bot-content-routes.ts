import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { BotContentStore } from '@sumistore/customer';
import {
  BotContentError,
  botCommands,
  renderBotText,
  type BotCommandSyncDto,
} from '@sumistore/contracts';

const scopes = ['default', 'all_private_chats'] as const;
export class BotContentService {
  constructor(
    readonly store: BotContentStore,
    private readonly token?: string,
    private readonly fetchImpl = fetch,
  ) {}
  async commands() {
    const content = await this.store.read();
    const values = Object.fromEntries(content.fields.map((f) => [f.key, f.value]));
    const row = (
      await this.store.pool.query("SELECT value FROM settings WHERE key='bot_commands_sync_v1'")
    ).rows[0];
    const stored: BotCommandSyncDto = row?.value ?? {
      status: 'UNKNOWN',
      revision: null,
      checkedAt: null,
      errorCode: null,
    };
    return {
      revision: content.revision,
      commands: botCommands(values),
      scopes: [...scopes],
      sync:
        stored.revision === content.revision ? stored : { ...stored, status: 'UNKNOWN' as const },
    };
  }
  private async telegram(method: string, body: unknown): Promise<unknown> {
    if (!this.token) throw new BotContentError('TELEGRAM_UNCONFIGURED', 503);
    for (let attempt = 0; attempt < 2; attempt++) {
      let response: Response;
      try {
        response = await this.fetchImpl(`https://api.telegram.org/bot${this.token}/${method}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(2000),
        });
      } catch {
        throw new BotContentError('TELEGRAM_UNAVAILABLE', 503);
      }
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        result?: unknown;
        error_code?: number;
        parameters?: { retry_after?: number };
      } | null;
      if (response.ok && data?.ok === true) return data.result;
      const wait = data?.parameters?.retry_after;
      if (data?.error_code === 429 && attempt < 1 && wait === 1) {
        await new Promise((resolve) => setTimeout(resolve, wait! * 1000));
        continue;
      }
      throw new BotContentError(
        data?.error_code === 429 ? 'TELEGRAM_RATE_LIMITED' : 'TELEGRAM_SYNC_FAILED',
        503,
      );
    }
    throw new BotContentError('TELEGRAM_SYNC_FAILED', 503);
  }
  async sync(revision: number, subject: string) {
    const c = await this.store.pool.connect();
    let locked = false;
    try {
      await this.store.owner(c, subject);
      locked = Boolean(
        (
          await c.query(
            "SELECT pg_try_advisory_lock(hashtextextended('bot-command-sync',0)) AS locked",
          )
        ).rows[0]?.locked,
      );
      if (!locked) throw new BotContentError('BOT_COMMAND_SYNC_BUSY', 409);
      const current = await this.commands();
      if (current.revision !== revision)
        throw new BotContentError('BOT_CONTENT_REVISION_CONFLICT', 409);
      // A recent successful revision is idempotent; older requests re-verify remote state.
      if (
        current.sync.status === 'SYNCED' &&
        Date.now() - Date.parse(current.sync.checkedAt ?? '') < 30000
      )
        return current;
      let errorCode: string | null = null;
      try {
        for (const type of scopes) {
          const body = { scope: { type }, language_code: '' };
          const result = await this.telegram('setMyCommands', {
            ...body,
            commands: current.commands,
          });
          if (result !== true) throw new BotContentError('TELEGRAM_SYNC_FAILED', 503);
          const actual = await this.telegram('getMyCommands', body);
          if (JSON.stringify(actual) !== JSON.stringify(current.commands))
            throw new BotContentError('TELEGRAM_SYNC_MISMATCH', 503);
        }
      } catch (error) {
        errorCode = error instanceof BotContentError ? error.code : 'TELEGRAM_SYNC_FAILED';
      }
      const sync: BotCommandSyncDto = {
        status: errorCode ? 'FAILED' : 'SYNCED',
        revision,
        checkedAt: new Date().toISOString(),
        errorCode,
      };
      await c.query('BEGIN');
      const actor = await this.store.owner(c, subject);
      await c.query(
        "INSERT INTO settings(key,value,updated_by) VALUES('bot_commands_sync_v1',$1::jsonb,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()",
        [JSON.stringify(sync), actor],
      );
      await c.query(
        "INSERT INTO audit_logs(admin_user_id,actor_subject,action,aggregate_type,metadata) VALUES($1,$2,'BOT_COMMANDS_SYNC','bot_content',$3::jsonb)",
        [actor, subject, JSON.stringify(sync)],
      );
      await c.query('COMMIT');
      if (errorCode) throw new BotContentError(errorCode, 503);
      return this.commands();
    } catch (error) {
      await c.query('ROLLBACK');
      throw error;
    } finally {
      if (locked)
        await c.query("SELECT pg_advisory_unlock(hashtextextended('bot-command-sync',0))");
      c.release();
    }
  }
}

export function registerBotContentRoutes(app: FastifyInstance, service?: BotContentService) {
  app.addHook('onRequest', async (request, reply) => {
    if (request.adminIdentity?.role !== 'owner')
      return reply
        .code(403)
        .send({ error: { code: 'ADMIN_OWNER_REQUIRED' }, requestId: request.id });
  });
  const revision = z
    .number()
    .int()
    .min(0)
    .max(Number.MAX_SAFE_INTEGER - 1);
  const patch = z
    .object({
      revision,
      values: z.record(z.string(), z.string()).refine((v) => Object.keys(v).length <= 100),
    })
    .strict();
  const reset = z
    .object({ revision, keys: z.array(z.string()).min(1).max(100), confirm: z.literal(true) })
    .strict();
  const preview = z.object({ key: z.string().max(100), value: z.string().max(3000) }).strict();
  app.setErrorHandler((error, request, reply) => {
    const known = error instanceof BotContentError;
    return reply.code(known ? error.status : 503).send({
      error: { code: known ? error.code : 'BOT_CONTENT_UNAVAILABLE' },
      requestId: request.id,
    });
  });
  const ready = () => {
    if (!service) throw new BotContentError('BOT_CONTENT_UNAVAILABLE', 503);
    return service;
  };
  app.get('/bot-content', async (request) => ({
    data: await ready().store.read(),
    requestId: request.id,
  }));
  app.get('/bot-commands', async (request) => ({
    data: await ready().commands(),
    requestId: request.id,
  }));
  app.patch('/bot-content', async (request) => {
    const parsed = patch.safeParse(request.body);
    if (!parsed.success) throw new BotContentError('BOT_CONTENT_INVALID_REQUEST');
    return {
      data: await ready().store.update(parsed.data, request.adminIdentity!.subject),
      requestId: request.id,
    };
  });
  app.post('/bot-content/reset', async (request) => {
    const parsed = reset.safeParse(request.body);
    if (!parsed.success) throw new BotContentError('BOT_CONTENT_INVALID_REQUEST');
    return {
      data: await ready().store.update(parsed.data, request.adminIdentity!.subject),
      requestId: request.id,
    };
  });
  app.post('/bot-content/preview', async (request) => {
    ready();
    const parsed = preview.safeParse(request.body);
    if (!parsed.success) throw new BotContentError('BOT_CONTENT_INVALID_REQUEST');
    const { key, value } = parsed.data;
    const text = renderBotText(
      { [key]: value },
      key,
      key === 'welcome.title' ? { storeName: 'Cửa hàng minh họa' } : {},
    );
    return {
      data: { example: true, label: 'Bản xem trước minh họa', parseMode: 'plain_text', text },
      requestId: request.id,
    };
  });
  app.post('/bot-commands/sync', async (request) => {
    const parsed = z.object({ revision }).strict().safeParse(request.body);
    if (!parsed.success) throw new BotContentError('BOT_CONTENT_INVALID_REQUEST');
    return {
      data: await ready().sync(parsed.data.revision, request.adminIdentity!.subject),
      requestId: request.id,
    };
  });
}
