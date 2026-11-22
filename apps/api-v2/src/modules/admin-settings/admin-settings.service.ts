import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { DatabaseService, type ReadExecutor } from '../../common/database/database.service.js';
import { AdminWriteDatabaseService } from '../../common/database/admin-write-database.service.js';
import { requireOwner, auditMutation } from '../../common/database/admin-mutation.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import { AdminMutationError } from '../../common/filters/http-errors.js';
import { settingsPatch } from './admin-settings.model.js';

const mapping = {
  salesMaintenance: 'sales_maintenance',
  catalogSyncIntervalSeconds: 'catalog_sync_interval_seconds',
  paymentEnabled: 'payment_runtime_enabled',
  purchaseEnabled: 'purchase_runtime_enabled',
  botPollingEnabled: 'bot_polling_enabled',
} as const;
const keys = Object.values(mapping);
type Row = { key: string; value: unknown; updated_at: string };
async function snapshot(reader: ReadExecutor) {
  const rows = (
    await reader.query<Row>(
      `SELECT key,value,updated_at::text FROM settings WHERE key=ANY($1::text[]) ORDER BY key`,
      [keys],
    )
  ).rows;
  return {
    revision: createHash('sha256').update(JSON.stringify(rows)).digest('hex'),
    overrides: rows.map((row) => {
      const value = row.value;
      const valid = value !== null && typeof value === 'object' && !Array.isArray(value);
      const clean =
        row.key === 'catalog_sync_interval_seconds'
          ? valid &&
            'seconds' in value &&
            [0, 300, 600, 900, 1800, 3600].includes(Number(value.seconds)) &&
            typeof value.seconds === 'number'
            ? { seconds: value.seconds }
            : null
          : valid && 'enabled' in value && typeof value.enabled === 'boolean'
            ? { enabled: value.enabled }
            : null;
      return { key: row.key, value: clean, updatedAt: row.updated_at };
    }),
  };
}
@Injectable()
export class AdminSettingsService {
  constructor(
    @Inject(DatabaseService) private readonly reads: DatabaseService,
    @Inject(AdminWriteDatabaseService) private readonly writes: AdminWriteDatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}
  read(subject: string) {
    return this.reads.read(async (reader) => {
      await requireMembership(reader, subject);
      return snapshot(reader);
    });
  }
  update(input: unknown, subject: string, requestId: string) {
    const parsed = settingsPatch.safeParse(input);
    if (!parsed.success) throw new AdminMutationError('INVALID_SETTINGS_PATCH');
    if (!this.config.API_V2_ADMIN_WRITES_ENABLED || !this.config.API_V2_ADMIN_WRITE_DATABASE_URL)
      throw new AdminMutationError('SETTINGS_WRITE_UNAVAILABLE');
    const patch = parsed.data;
    return this.writes.transaction(async (writer) => {
      let actorId: string;
      try {
        actorId = await requireOwner(writer, subject);
      } catch (error) {
        if (error instanceof ForbiddenException)
          throw new AdminMutationError('ADMIN_OWNER_REQUIRED');
        throw error;
      }
      // Lock existing overrides. SERIALIZABLE also detects first-insert races
      // against V1's unversioned upsert, without locking the whole settings table.
      await writer.query(
        'SELECT key FROM settings WHERE key=ANY($1::text[]) ORDER BY key FOR UPDATE',
        [keys],
      );
      const current = await snapshot(writer);
      if (current.revision !== patch.revision) throw new AdminMutationError('REVISION_CONFLICT');
      const changed: string[] = [];
      for (const [field, key] of Object.entries(mapping)) {
        const value = patch.values[field as keyof typeof mapping];
        if (value === undefined) continue;
        const payload =
          field === 'catalogSyncIntervalSeconds' ? { seconds: value } : { enabled: value };
        const result = await writer.query(
          `INSERT INTO settings(key,value,updated_by,updated_at)
          SELECT $1,$2::jsonb,$3,clock_timestamp() WHERE EXISTS(SELECT 1 FROM admin_users WHERE auth_subject=$4 AND active=true AND role='OWNER')
          ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=excluded.updated_at
          RETURNING key`,
          [key, JSON.stringify(payload), actorId, subject],
        );
        if (!result.rows.length) throw new AdminMutationError('REVISION_CONFLICT');
        changed.push(key);
      }
      const next = await snapshot(writer);
      await auditMutation(writer, {
        actorId,
        subject,
        requestId,
        action: 'ADMIN_SETTINGS_UPDATED',
        aggregate: 'settings',
        metadata: { keys: changed, previousRevision: current.revision, revision: next.revision },
      });
      return next;
    }, 'SERIALIZABLE').catch((error: unknown) => {
      if (error instanceof AdminMutationError || error instanceof BadRequestException)
        throw error;
      throw new AdminMutationError('SETTINGS_WRITE_FAILED');
    });
  }
}
