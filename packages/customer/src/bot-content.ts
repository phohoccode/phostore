import type { Pool, PoolClient } from 'pg';
import {
  botContentRegistry,
  validateBotText,
  BotContentError,
  type BotContentDto,
  type BotContentValues,
  type BotContentPatch,
  type BotContentReset,
} from '@sumistore/contracts';

export class BotContentStore {
  constructor(
    readonly pool: Pool,
    private readonly defaults: BotContentValues = {},
  ) {}
  async read(): Promise<BotContentDto> {
    const row = (
      await this.pool.query("SELECT value,updated_at FROM settings WHERE key='bot_content_v1'")
    ).rows[0];
    const values = row?.value?.values ?? {};
    return {
      revision: row?.value?.revision ?? 0,
      updatedAt: row ? new Date(row.updated_at).toISOString() : null,
      fields: botContentRegistry.map((field) => ({
        ...field,
        default: this.defaults[field.key] ?? field.default,
        value: values[field.key] ?? this.defaults[field.key] ?? field.default,
        overridden: Object.hasOwn(values, field.key),
      })),
    };
  }
  async owner(client: PoolClient, subject: string) {
    const actor = (
      await client.query(
        "SELECT id FROM admin_users WHERE auth_subject=$1 AND active AND role='OWNER' FOR SHARE",
        [subject],
      )
    ).rows[0];
    if (!actor) throw new BotContentError('ADMIN_OWNER_REQUIRED', 403);
    return actor.id as string;
  }
  async update(input: BotContentPatch | BotContentReset, subject: string): Promise<BotContentDto> {
    if (!Number.isSafeInteger(input.revision) || input.revision < 0)
      throw new BotContentError('BOT_CONTENT_INVALID_REVISION');
    const reset = 'keys' in input;
    const keys = reset ? input.keys : Object.keys(input.values);
    if (
      !keys.length ||
      keys.length > botContentRegistry.length ||
      new Set(keys).size !== keys.length ||
      keys.some((key) => !botContentRegistry.some((f) => f.key === key)) ||
      (reset && input.confirm !== true)
    )
      throw new BotContentError('BOT_CONTENT_INVALID_FIELD');
    if (!reset) keys.forEach((key) => validateBotText(key, input.values[key]));
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      const actor = await this.owner(c, subject);
      // Also works during rolling deployment before the forward seed migration.
      await c.query(
        `INSERT INTO settings(key,value) VALUES('bot_content_v1','{"revision":0,"values":{}}') ON CONFLICT(key) DO NOTHING`,
      );
      const row = (
        await c.query("SELECT value FROM settings WHERE key='bot_content_v1' FOR UPDATE")
      ).rows[0]!;
      if (row.value.revision !== input.revision)
        throw new BotContentError('BOT_CONTENT_REVISION_CONFLICT', 409);
      const values: BotContentValues = { ...row.value.values };
      for (const key of keys) {
        if (reset) delete values[key];
        else values[key] = input.values[key]!;
      }
      await c.query(
        "UPDATE settings SET value=$1::jsonb,updated_by=$2,updated_at=now() WHERE key='bot_content_v1'",
        [JSON.stringify({ revision: input.revision + 1, values }), actor],
      );
      await c.query(
        "INSERT INTO audit_logs(admin_user_id,actor_subject,action,aggregate_type,metadata) VALUES($1,$2,$3,'bot_content',$4::jsonb)",
        [
          actor,
          subject,
          reset ? 'BOT_CONTENT_RESET' : 'BOT_CONTENT_UPDATED',
          JSON.stringify({ keys, revision: input.revision + 1 }),
        ],
      );
      await c.query('COMMIT');
    } catch (error) {
      await c.query('ROLLBACK');
      throw error;
    } finally {
      c.release();
    }
    return this.read();
  }
}

/** One in-flight read per process. On failure retain last good copy and back off. */
export class BotContentCache {
  private values: BotContentValues;
  private until = 0;
  private pending: Promise<BotContentValues> | undefined;
  constructor(
    private readonly store: Pick<BotContentStore, 'read'>,
    defaults: BotContentValues = {},
    private readonly ttlMs = 15000,
    private readonly now = Date.now,
  ) {
    this.values = defaults;
  }
  get(): Promise<BotContentValues> {
    if (this.pending) return this.pending;
    if (this.now() < this.until) return Promise.resolve(this.values);
    this.pending = this.store
      .read()
      .then((dto) => {
        const next: BotContentValues = {};
        dto.fields.forEach((f) => {
          next[f.key] = validateBotText(f.key, f.value);
        });
        this.values = next;
        return next;
      })
      .catch(() => this.values)
      .finally(() => {
        this.until = this.now() + this.ttlMs;
        this.pending = undefined;
      });
    return this.pending;
  }
}
