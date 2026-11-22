import { HttpException, Inject, Injectable } from '@nestjs/common';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import {
  BotContentError,
  botCommands,
  botContentRegistry,
  renderBotText,
  validateBotText,
  type BotCommandsDto,
  type BotCommandSyncDto,
  type BotContentValues,
} from '@sumistore/contracts';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { AdminWriteDatabaseService } from '../../common/database/admin-write-database.service.js';
import { DatabaseService, type ReadExecutor } from '../../common/database/database.service.js';

const scopes = ['default', 'all_private_chats'] as const;
const revisionSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER - 1);
const patchSchema = z.object({
  revision: revisionSchema,
  values: z.record(z.string(), z.string()).refine((values) => Object.keys(values).length <= 100),
}).strict();
const resetSchema = z.object({ revision: revisionSchema, keys: z.array(z.string()).min(1).max(100), confirm: z.literal(true) }).strict();
const previewSchema = z.object({ key: z.string().max(100), value: z.string().max(3000) }).strict();
const syncSchema = z.object({ revision: revisionSchema }).strict();
type Stored = { revision?: unknown; values?: unknown };
function configuredDefaults(config: ApiV2Config): BotContentValues {
  return {
    'store.name': config.STORE_DISPLAY_NAME,
    'support.instructions': config.STORE_SUPPORT_TEXT,
    ...(config.STORE_TERMS_TEXT ? { 'terms.body': config.STORE_TERMS_TEXT } : {}),
  };
}
function valuesOf(value: unknown): BotContentValues {
  return value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    'values' in value &&
    value.values &&
    typeof value.values === 'object' &&
    !Array.isArray(value.values)
    ? Object.fromEntries(
        Object.entries(value.values).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string',
        ),
      )
    : {};
}
function contentDto(
  row: Record<string, unknown> | undefined,
  defaults: BotContentValues = {},
) {
  const stored = (row?.value ?? {}) as Stored;
  const values = valuesOf(stored);
  const revision = Number.isSafeInteger(stored.revision) ? Number(stored.revision) : 0;
  return {
    revision,
    updatedAt: row?.updated_at ? new Date(String(row.updated_at)).toISOString() : null,
    fields: botContentRegistry.map((field) => ({
      ...field,
      default: defaults[field.key] ?? field.default,
      value: values[field.key] ?? defaults[field.key] ?? field.default,
      overridden: Object.hasOwn(values, field.key),
    })),
  };
}
function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new BotContentError('BOT_CONTENT_INVALID_REQUEST');
  return parsed.data;
}

@Injectable()
export class BotContentService {
  private readonly defaults: BotContentValues;
  constructor(
    @Inject(DatabaseService) private readonly reads: DatabaseService,
    @Inject(AdminWriteDatabaseService) private readonly writes: AdminWriteDatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {
    this.defaults = configuredDefaults(config);
  }

  async read(subject: string) {
    return this.ownerRead(subject, async (db) => this.content(db));
  }

  async update(body: unknown, subject: string, reset = false) {
    await this.ownerRead(subject, async () => undefined);
    const input = reset ? parse(resetSchema, body) : parse(patchSchema, body);
    const keys = 'keys' in input ? input.keys : Object.keys(input.values);
    if (!keys.length || keys.length > botContentRegistry.length || new Set(keys).size !== keys.length ||
        keys.some((key) => !botContentRegistry.some((field) => field.key === key)))
      throw new BotContentError('BOT_CONTENT_INVALID_FIELD');
    if ('values' in input)
      for (const key of keys) validateBotText(key, input.values[key]);
    return this.writes.transaction(async (db) => {
      const actor = await this.owner(db, subject);
      await db.query(
        'INSERT INTO settings(key,value,updated_by) VALUES(\'bot_content_v1\',\'{"revision":0,"values":{}}\'::jsonb,$1) ON CONFLICT(key) DO NOTHING',
        [actor],
      );
      const row = (
        await db.query("SELECT value FROM settings WHERE key='bot_content_v1' FOR UPDATE", [])
      ).rows[0];
      const current = contentDto(row, this.defaults);
      if (current.revision !== input.revision)
        throw new HttpException('BOT_CONTENT_REVISION_CONFLICT', 409);
      const values = valuesOf(row?.value);
      for (const key of keys) {
        if ('keys' in input) delete values[key];
        else values[key] = input.values[key]!;
      }
      const nextRevision = current.revision + 1;
      await db.query(
        "UPDATE settings SET value=$1::jsonb,updated_by=$2,updated_at=now() WHERE key='bot_content_v1'",
        [JSON.stringify({ revision: nextRevision, values }), actor],
      );
      await db.query(
        "INSERT INTO audit_logs(admin_user_id,actor_subject,action,aggregate_type,metadata) VALUES($1,$2,$3,'bot_content',$4::jsonb)",
        [
          actor,
          subject,
          reset ? 'BOT_CONTENT_RESET' : 'BOT_CONTENT_UPDATED',
          JSON.stringify({ keys, revision: nextRevision }),
        ],
      );
      return this.content(db);
    }).catch(this.databaseError);
  }

  async preview(body: unknown, subject: string) {
    await this.ownerRead(subject, async () => undefined);
    const { key, value } = parse(previewSchema, body);
    const text = renderBotText(
      { [key]: value },
      key,
      key === 'welcome.title' ? { storeName: 'Cửa hàng minh họa' } : {},
    );
    return { example: true, label: 'Bản xem trước minh họa', parseMode: 'plain_text', text };
  }

  commands(subject: string) {
    return this.ownerRead(subject, (db) => this.commandState(db));
  }

  async sync(body: unknown, subject: string) {
    await this.ownerRead(subject, async () => undefined);
    const { revision } = parse(syncSchema, body);
    const result = await this.writes.withBotCommandSyncLock(async (db, persist) => {
      await this.owner(db, subject);
      const current = await this.commandState(db);
      if (current.revision !== revision)
        throw new HttpException('BOT_CONTENT_REVISION_CONFLICT', 409);
      if (current.sync.status === 'SYNCED' && Date.now() - Date.parse(current.sync.checkedAt ?? '') < 30_000)
        return { current, errorCode: null };

      let errorCode: string | null = null;
      try {
        for (const type of scopes) {
          const options = { scope: { type }, language_code: '' };
          if (await this.telegram('setMyCommands', { ...options, commands: current.commands }) !== true)
            throw new BotContentError('TELEGRAM_SYNC_FAILED', 503);
          const actual = await this.telegram('getMyCommands', options);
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
      await persist(async (db) => {
        const actor = await this.owner(db, subject);
        const latest = await this.commandState(db);
        if (latest.revision !== revision)
          throw new HttpException('BOT_CONTENT_REVISION_CONFLICT', 409);
        await db.query(
          "INSERT INTO settings(key,value,updated_by) VALUES('bot_commands_sync_v1',$1::jsonb,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()",
          [JSON.stringify(sync), actor],
        );
        await db.query(
          "INSERT INTO audit_logs(admin_user_id,actor_subject,action,aggregate_type,metadata) VALUES($1,$2,'BOT_COMMANDS_SYNC','bot_content',$3::jsonb)",
          [actor, subject, JSON.stringify(sync)],
        );
      });
      if (errorCode) return { current, errorCode };
      // A content edit during the remote call leaves that revision unsynced.
      return { current: await this.commandState(db), errorCode };
    }).catch(this.databaseError);
    if (result.errorCode) throw new BotContentError(result.errorCode, 503);
    return result.current;
  }

  private async content(db: ReadExecutor) {
    const row = (await db.query("SELECT value,updated_at FROM settings WHERE key='bot_content_v1'")).rows[0];
    return contentDto(row, this.defaults);
  }

  private async commandState(db: ReadExecutor): Promise<BotCommandsDto> {
    const content = await this.content(db);
    const values = Object.fromEntries(content.fields.map((field) => [field.key, field.value]));
    const row = (await db.query<{ value: BotCommandSyncDto }>(
      "SELECT value FROM settings WHERE key='bot_commands_sync_v1'",
    )).rows[0];
    const sync = row?.value ?? { status: 'UNKNOWN', revision: null, checkedAt: null, errorCode: null };
    return {
      revision: content.revision,
      commands: botCommands(values),
      scopes: [...scopes],
      sync: sync.revision === content.revision ? sync : { ...sync, status: 'UNKNOWN' },
    };
  }

  private ownerRead<T>(subject: string, task: (db: ReadExecutor) => Promise<T>) {
    return this.reads.read(async (db) => {
      await this.owner(db, subject);
      return task(db);
    }).catch(this.databaseError);
  }

  private async owner(db: ReadExecutor, subject: string) {
    const actor = (await db.query<{ id: string }>(
      "SELECT id FROM admin_users WHERE auth_subject=$1 AND active AND role='OWNER'",
      [subject],
    )).rows[0];
    if (!actor) throw new HttpException('ADMIN_OWNER_REQUIRED', 403);
    return actor.id;
  }

  private databaseError(error: unknown): never {
    if (error instanceof HttpException &&
        ['ADMIN_OWNER_REQUIRED', 'BOT_CONTENT_REVISION_CONFLICT', 'BOT_COMMAND_SYNC_BUSY'].includes(error.message))
      throw new BotContentError(error.message, error.getStatus());
    throw new BotContentError('BOT_CONTENT_UNAVAILABLE', 503);
  }

  private async telegram(method: 'setMyCommands' | 'getMyCommands', body: unknown): Promise<unknown> {
    const token = this.config.API_V2_TELEGRAM_BOT_TOKEN;
    if (!token) throw new BotContentError('TELEGRAM_UNCONFIGURED', 503);
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST',
        redirect: 'error',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(2000),
      }).catch(() => null);
      if (!response) throw new BotContentError('TELEGRAM_UNAVAILABLE', 503);
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        result?: unknown;
        error_code?: number;
        parameters?: { retry_after?: number };
      } | null;
      if (response.ok && data?.ok === true) return data.result;
      if (data?.error_code === 429 && data.parameters?.retry_after === 1 && attempt === 0) {
        await delay(1000);
        continue;
      }
      throw new BotContentError(data?.error_code === 429 ? 'TELEGRAM_RATE_LIMITED' : 'TELEGRAM_SYNC_FAILED', 503);
    }
    throw new BotContentError('TELEGRAM_SYNC_FAILED', 503);
  }
}
