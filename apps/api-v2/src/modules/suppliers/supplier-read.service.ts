import {
  BadRequestException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import { DatabaseService, type ReadExecutor } from '../../common/database/database.service.js';
import { money, timestamp } from '../catalog/catalog-read.model.js';

const supplierId = z.string().regex(/^[a-z][a-z0-9_-]{1,63}$/);
const pageQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(100).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();
type WalletSnapshot = {
  amount: unknown;
  fetched_at: Date | string | null;
  last_attempt_at: Date | string | null;
  failed: boolean;
};
type WalletReader = (reader: ReadExecutor, id: string) => Promise<WalletSnapshot | undefined>;
const nativeWallet: WalletReader = async (reader, id) => {
  const result = await reader.query<WalletSnapshot>(
    `SELECT CASE WHEN jsonb_typeof(data->'balanceVnd') IN ('string','number')
        THEN data->>'balanceVnd'
        WHEN data->'money'->>'currency'='VND' THEN data->'money'->>'amount' END AS amount,
      fetched_at,last_attempt_at,(error_code IS NOT NULL) AS failed
     FROM supplier_read_state WHERE supplier_id=$1 AND endpoint='balance'`,
    [id],
  );
  return result.rows[0];
};
const walletReaders: ReadonlyMap<string, WalletReader> = new Map([
  [
    'sumistore',
    async (reader: ReadExecutor) => {
      const result = await reader.query<WalletSnapshot>(
        `SELECT snapshot.amount_vnd AS amount,snapshot.checked_at AS fetched_at,
        latest.started_at AS last_attempt_at,COALESCE(latest.status='FAILED',false) AS failed
       FROM (SELECT 1) anchor
       LEFT JOIN LATERAL (SELECT amount_vnd,checked_at FROM supplier_balance_snapshots
         WHERE source='SUMISTORE' ORDER BY checked_at DESC,id DESC LIMIT 1) snapshot ON true
       LEFT JOIN LATERAL (SELECT started_at,status FROM catalog_sync_runs WHERE kind='BALANCE'
         AND (supplier_id='sumistore' OR supplier_id IS NULL) ORDER BY started_at DESC,id DESC LIMIT 1) latest ON true`,
      );
      return result.rows[0];
    },
  ],
  ['canboso', nativeWallet],
  ['vuavia', nativeWallet],
]);

@Injectable()
export class SupplierReadService {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
  ) {}
  list(input: unknown, subject: string) {
    const parsed = pageQuery.safeParse(input);
    if (!parsed.success) throw new BadRequestException();
    const q = parsed.data;
    return this.database.read(async (reader) => {
      await requireMembership(reader, subject);
      const total = (
        await reader.query<{ total: number }>('SELECT count(*)::int AS total FROM suppliers')
      ).rows[0]!.total;
      const result = await reader.query<{
        id: string;
        display_name: string;
        status: string;
        last_synced_at: Date | string | null;
      }>(
        `SELECT s.id,s.display_name,s.status,latest.last_synced_at
          FROM suppliers s LEFT JOIN LATERAL (
            SELECT max(p.synced_at) AS last_synced_at FROM catalog_supplier_projection p WHERE p.supplier_id=s.id
          ) latest ON true ORDER BY s.id LIMIT $1 OFFSET $2`,
        [q.limit, (q.page - 1) * q.limit],
      );
      return {
        items: result.rows.map((row) => {
          const syncedAt = timestamp(row.last_synced_at);
          const age = syncedAt ? Date.now() - Date.parse(syncedAt) : NaN;
          return {
            id: row.id,
            displayName: row.display_name,
            status: row.status,
            lastSyncedAt: syncedAt,
            snapshotFreshness: !syncedAt
              ? 'UNKNOWN'
              : age >= 0 && age <= this.config.API_V2_STOCK_MAX_AGE_SECONDS * 1000
                ? 'FRESH'
                : 'STALE',
            walletReadSupported: walletReaders.has(row.id),
          };
        }),
        page: q.page,
        limit: q.limit,
        total,
      };
    });
  }
  wallet(id: string, subject: string) {
    if (!supplierId.safeParse(id).success) throw new BadRequestException();
    return this.database.read(async (reader) => {
      await requireMembership(reader, subject);
      const supplier = await reader.query('SELECT id FROM suppliers WHERE id=$1', [id]);
      if (!supplier.rows[0]) throw new NotFoundException();
      const readWallet = walletReaders.get(id);
      if (!readWallet) throw new HttpException('Capability not available.', 409);
      const snapshot = await readWallet(reader, id);
      const amount = money(snapshot?.amount);
      const fetchedAt = timestamp(snapshot?.fetched_at ?? null);
      const age = fetchedAt ? Date.now() - Date.parse(fetchedAt) : NaN;
      return {
        supplierId: id,
        currency: 'VND',
        balanceVnd: amount,
        lowBalanceThresholdVnd: this.config.API_V2_LOW_BALANCE_THRESHOLD_VND,
        isLowBalance:
          amount === null ? null : amount < this.config.API_V2_LOW_BALANCE_THRESHOLD_VND,
        freshness:
          amount === null || !fetchedAt
            ? 'UNKNOWN'
            : snapshot?.failed ||
                !(age >= 0 && age <= this.config.API_V2_STOCK_MAX_AGE_SECONDS * 1000)
              ? 'STALE'
              : 'FRESH',
        fetchedAt,
        lastAttemptAt: timestamp(snapshot?.last_attempt_at ?? null),
        snapshotStatus:
          amount === null ? 'UNAVAILABLE' : snapshot?.failed ? 'LAST_READ_FAILED' : 'AVAILABLE',
      };
    });
  }

  health(id: string, subject: string) {
    if (!supplierId.safeParse(id).success) throw new BadRequestException();
    return this.database.read(async (reader) => {
      await requireMembership(reader, subject);
      const supplier = (
        await reader.query<{ id: string; display_name: string; status: string }>(
          'SELECT id,display_name,status FROM suppliers WHERE id=$1',
          [id],
        )
      ).rows[0];
      if (!supplier) throw new NotFoundException();
      const latest = (
        await reader.query<{ synced_at: Date | string | null }>(
          `SELECT max(synced_at) AS synced_at FROM catalog_supplier_projection WHERE supplier_id=$1`,
          [id],
        )
      ).rows[0];
      const run = (
        await reader.query<{
          started_at: Date | string | null;
          status: string;
          error_code: string | null;
        }>(
          `SELECT started_at,status,error_code FROM catalog_sync_runs
           WHERE supplier_id=$1 OR ($1='sumistore' AND supplier_id IS NULL)
           ORDER BY started_at DESC LIMIT 1`,
          [id],
        )
      ).rows[0];
      const syncedAt = timestamp(latest?.synced_at ?? null);
      const age = syncedAt ? Date.now() - Date.parse(syncedAt) : NaN;
      const sales = await this.salesStatus(reader, id, supplier.status);
      return {
        supplierId: id,
        displayName: supplier.display_name,
        configured: true,
        supplierStatus: supplier.status,
        freshness:
          !syncedAt || !Number.isFinite(age)
            ? 'UNKNOWN'
            : age >= 0 && age <= this.config.API_V2_STOCK_MAX_AGE_SECONDS * 1000
              ? 'FRESH'
              : 'STALE',
        fetchedAt: syncedAt,
        lastAttemptAt: timestamp(run?.started_at ?? null),
        refreshAvailableAt: null,
        errorCode: run?.status === 'FAILED' ? run.error_code : null,
        sales,
        operations: {
          sync: false,
          walletRefresh: false,
          reason: 'V1_OWNER_ACTIVE',
        },
      };
    });
  }

  private async salesStatus(reader: ReadExecutor, id: string, supplierStatus: string) {
    if (id === 'canboso') {
      const row = (
        await reader.query<{ enabled: boolean }>(
          'SELECT enabled FROM canboso_purchase_control WHERE singleton',
        )
      ).rows[0];
      return {
        supplierId: id,
        enabled: row?.enabled === true,
        supplierStatus,
        runtimePurchaseEnabled: false,
        requiresOwnerApproval: false,
      };
    }
    if (id === 'vuavia') {
      const row = (
        await reader.query<{ enabled: boolean; currency_verified: boolean }>(
          'SELECT enabled,currency_verified FROM vuavia_purchase_control WHERE singleton',
        )
      ).rows[0];
      return {
        supplierId: id,
        enabled: row?.enabled === true && row?.currency_verified === true,
        currencyVerified: row?.currency_verified === true,
        supplierStatus,
        runtimePurchaseEnabled: false,
        requiresOwnerApproval: true,
      };
    }
    return {
      supplierId: id,
      enabled: supplierStatus === 'ENABLED',
      supplierStatus,
      runtimePurchaseEnabled: false,
      requiresOwnerApproval: false,
    };
  }
}
