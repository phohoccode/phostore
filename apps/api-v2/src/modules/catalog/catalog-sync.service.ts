import {
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { createRuntimePool } from '@sumistore/database/pool';
import { z } from 'zod';
import {
  CatalogSync,
  CatalogError,
  CanbosoDatabaseQuota,
  CanbosoReadService,
  SupplierReadError,
  SupplierBalanceSync,
  VuaviaReadService,
  type SyncInput,
} from '@sumistore/catalog';
import {
  SupplierRegistry,
  SumistoreClient,
  SumistoreSupplierAdapter,
  createCanbosoSupplierAdapter,
  createVuaviaSupplierAdapter,
} from '@sumistore/sumistore';
import {
  CanbosoSalesControl,
  SupplierSalesControl,
  SumistoreSalesControl,
  VuaviaSalesControl,
  type SupplierSalesControlAdapter,
} from '@sumistore/catalog';
import type { SupplierApproval } from '@sumistore/contracts';
import { API_V2_CONFIG, type ApiV2Config } from '../../common/config/config.js';
import { requireMembership } from '../../common/auth/admin-auth.js';
import { DatabaseService } from '../../common/database/database.service.js';
import { requireOwner } from '../../common/database/admin-mutation.js';
import { liveSupplierFingerprint } from '../fulfillment/live-supplier-approval.js';

export const trigger = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('FULL') }).strict(),
  z.object({ kind: z.literal('BALANCE') }).strict(),
  z
    .object({ kind: z.literal('PRODUCT'), productId: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/) })
    .strict(),
  z
    .object({
      kind: z.literal('PARTIAL'),
      search: z.string().max(200).optional(),
      categoryId: z.string().max(200).optional(),
      inStockOnly: z.boolean().optional(),
    })
    .strict(),
]);

@Injectable()
export class CatalogSyncService implements OnApplicationShutdown {
  private readonly pool: ReturnType<typeof createRuntimePool> | undefined;
  private readonly sync: CatalogSync | undefined;
  private readonly canboso: CanbosoReadService | undefined;
  private readonly vuavia: VuaviaReadService | undefined;
  private readonly salesControls: SupplierSalesControl | undefined;
  private readonly balances: SupplierBalanceSync | undefined;

  constructor(
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(DatabaseService) private readonly database: DatabaseService,
  ) {
    if (!config.API_V2_CATALOG_READ_ENABLED || !config.API_V2_CATALOG_DATABASE_URL) return;
    const url = new URL(config.API_V2_CATALOG_DATABASE_URL);
    url.searchParams.set('application_name', 'phostore-api-v2-catalog');
    this.pool = createRuntimePool(
      { DATABASE_URL: url.toString(), APP_ENV: config.APP_ENV },
      {
        max: 2,
        connectionTimeoutMillis: config.API_V2_DB_TIMEOUT_MS,
        query_timeout: 15000,
        statement_timeout: 15000,
        idleTimeoutMillis: 5000,
        allowExitOnIdle: true,
      },
    );
    this.pool.on('error', () => undefined);
    const registry = new SupplierRegistry();
    const balanceSources: Array<{ supplierId: string; refresh: () => Promise<number> }> = [];
    if (config.API_V2_SUMISTORE_PARTNER_API_KEY) {
      const sumistore = new SumistoreSupplierAdapter(
        new SumistoreClient({
          liveReadOnly: true,
          apiKey: config.API_V2_SUMISTORE_PARTNER_API_KEY,
          maxRetries: 2,
          minIntervalMs: 600,
        }),
      );
      registry.register(sumistore);
      balanceSources.push({ supplierId: 'sumistore', refresh: () => sumistore.getBalance() });
      this.sync = new CatalogSync(this.pool, registry.catalog('sumistore'), {
        batchSize: config.API_V2_CATALOG_SYNC_BATCH_SIZE,
        maxPages: config.API_V2_CATALOG_SYNC_MAX_PAGES,
        timeoutMs: config.API_V2_CATALOG_SYNC_TIMEOUT_MS,
        lowBalanceVnd: config.API_V2_LOW_BALANCE_THRESHOLD_VND,
        maxMissingBps: config.API_V2_CATALOG_MAX_MISSING_BPS,
      });
    }
    if (config.API_V2_CANBOSO_BUYER_API_KEY) {
      const canbosoAdapter = createCanbosoSupplierAdapter({
        buyerKey: config.API_V2_CANBOSO_BUYER_API_KEY,
        readOnlyEnabled: true,
        quotaStore: new CanbosoDatabaseQuota(this.pool),
      });
      registry.register(canbosoAdapter);
      balanceSources.push({ supplierId: 'canboso', refresh: () => canbosoAdapter.getBalance() });
      this.canboso = new CanbosoReadService(this.pool, registry, canbosoAdapter.client.configured);
    }
    if (config.API_V2_VUAVIA_API_KEY) {
      const vuaviaAdapter = createVuaviaSupplierAdapter({ apiKey: config.API_V2_VUAVIA_API_KEY });
      registry.register(vuaviaAdapter);
      balanceSources.push({
        supplierId: 'vuavia',
        refresh: async () => {
          const currency = await this.pool!.query(
            'SELECT 1 FROM vuavia_purchase_control WHERE singleton AND currency_verified',
          );
          if (!currency.rows.length) throw new Error('SUPPLIER_CURRENCY_UNVERIFIED');
          const wallet = await vuaviaAdapter.getWallet();
          const amount = Number(wallet.money.amount);
          if (wallet.money.currency !== 'VND' || !Number.isSafeInteger(amount) || amount < 0)
            throw new Error('SUPPLIER_INVALID_SCHEMA');
          return amount;
        },
      });
      this.vuavia = new VuaviaReadService(this.pool, vuaviaAdapter);
    }
    const controls: Array<readonly [string, SupplierSalesControlAdapter]> = [];
    if (this.canboso)
      controls.push(['canboso', new CanbosoSalesControl(this.pool, this.canboso, config.API_V2_FULFILLMENT_LIVE_ENABLED)]);
    if (this.vuavia)
      controls.push(['vuavia', new VuaviaSalesControl(this.pool, this.vuavia, config.API_V2_FULFILLMENT_LIVE_ENABLED)]);
    if (config.API_V2_SUMISTORE_PARTNER_API_KEY) {
      const sumistore = new SumistoreSalesControl(
        this.pool,
        config.API_V2_FULFILLMENT_LIVE_ENABLED,
        async () => {
          await this.sync?.refreshBalance('system:catalog-sales');
          const row = (await this.pool!.query<{ amount_vnd: string }>(
            "SELECT amount_vnd FROM supplier_balance_snapshots WHERE source='SUMISTORE' ORDER BY checked_at DESC LIMIT 1",
          )).rows[0];
          return Number(row?.amount_vnd ?? 0);
        },
      );
      controls.push(['sumistore', sumistore]);
    }
    if (controls.length) this.salesControls = new SupplierSalesControl(controls);
    if (balanceSources.length)
      this.balances = new SupplierBalanceSync(
        this.pool, balanceSources, config.API_V2_LOW_BALANCE_THRESHOLD_VND,
        async (client, snapshotId, supplierId) => {
          const fingerprint = liveSupplierFingerprint(config, supplierId);
          if (!fingerprint) throw new Error('SUPPLIER_CONFIG_OR_CONSENT_MISSING');
          await client.query(
            'INSERT INTO api_v2_wallet_snapshot_bindings(snapshot_id,credential_fingerprint) VALUES($1,$2)',
            [snapshotId, fingerprint],
          );
        },
      );
  }

  get available() {
    return !!this.sync;
  }

  get balanceAvailable() {
    return !!this.balances;
  }

  async refreshScheduledBalances() {
    await this.authorize();
    if (!this.balances) throw new ServiceUnavailableException('SUPPLIER_CONFIG_OR_CONSENT_MISSING');
    return this.balances.refreshAll('system:api-v2-worker');
  }

  private async authorize(subject?: string) {
    if (!this.pool) throw new ServiceUnavailableException('SUPPLIER_CONFIG_OR_CONSENT_MISSING');
    await this.database.read(async (db) => {
      if (subject) await requireMembership(db, subject);
      if (!this.config.API_V2_WORKER_ENABLED || this.config.API_V2_WORKER_OWNER !== 'V2')
        throw new ConflictException('CATALOG_V1_OWNER_ACTIVE');
      const result = await db.query(
        "SELECT 1 FROM api_v2_worker_leases WHERE singleton AND owner='V2'",
      );
      if (!result.rows.length) throw new ConflictException('CATALOG_V1_OWNER_ACTIVE');
    });
    const privilege = await this.pool.query<{ allowed: boolean }>(
      `SELECT NOT (rolsuper OR rolbypassrls)
        AND NOT has_schema_privilege(current_user,current_schema(),'CREATE') AS allowed
        FROM pg_roles WHERE rolname=current_user`,
    );
    if (privilege.rows[0]?.allowed !== true) throw new ServiceUnavailableException();
  }

  async start(input: SyncInput, subject: string) {
    await this.authorize(subject);
    if (!this.sync) throw new ServiceUnavailableException('SUPPLIER_CONFIG_OR_CONSENT_MISSING');
    try {
      return await this.sync.start(input, subject);
    } catch (error) {
      if (error instanceof CatalogError) throw new HttpException(error.code, error.httpStatus);
      throw error;
    }
  }

  async refresh(
    supplier: 'canboso' | 'vuavia',
    endpoint: 'products' | 'balance' | 'orders',
    subject: string,
  ) {
    await this.authorize(subject);
    try {
      if (supplier === 'canboso' && this.canboso) return await this.canboso.refresh(endpoint);
      if (supplier === 'vuavia' && this.vuavia) return await this.vuavia.refresh(endpoint, subject);
    } catch (error) {
      if (error instanceof SupplierReadError) throw new HttpException(error.code, error.httpStatus);
      throw error;
    }
    throw new ServiceUnavailableException('SUPPLIER_CONFIG_OR_CONSENT_MISSING');
  }

  async refreshBalance(subject: string) {
    await this.authorize(subject);
    if (!this.sync) throw new ServiceUnavailableException('SUPPLIER_CONFIG_OR_CONSENT_MISSING');
    try {
      await this.sync.refreshBalance(subject);
    } catch (error) {
      if (error instanceof CatalogError) throw new HttpException(error.code, error.httpStatus);
      throw error;
    }
  }

  async salesStatus(supplierId: string, subject: string) {
    await this.authorize(subject);
    if (!this.salesControls?.supports(supplierId))
      throw new HttpException('SUPPLIER_SALES_CONTROL_UNAVAILABLE', 503);
    return this.salesControls.status(supplierId);
  }

  async salesAction(supplierId: string, action: 'enable' | 'disable', actor: string, approval?: SupplierApproval) {
    await this.authorize(actor);
    if (!this.salesControls?.supports(supplierId))
      throw new HttpException('SUPPLIER_SALES_CONTROL_UNAVAILABLE', 503);
    const ownerRequired = this.salesControls.requiresOwnerApproval(supplierId);
    if (approval && !ownerRequired) throw new BadRequestException('INVALID_SALES_ACTION');
    if (ownerRequired && action === 'enable') await this.database.read((db) => requireOwner(db, actor));
    try {
      return action === 'enable'
        ? await this.salesControls.enable(supplierId, actor, approval)
        : await this.salesControls.disable(supplierId, actor);
    } catch (error) {
      if (error instanceof CatalogError || error instanceof SupplierReadError)
        throw new HttpException(error.code, error.httpStatus);
      throw error;
    }
  }

  async run() {
    if (!this.sync || !this.pool)
      return { status: 'REQUIRES_OWNER' as const, errorCode: 'CATALOG_PROVIDER_UNAVAILABLE' };
    await this.authorize();
    if (this.canboso) await this.canboso.refresh('products').catch(() => undefined);
    if (this.vuavia?.isConfigured) await this.vuavia.refresh('products').catch(() => undefined);
    const id = await this.sync.start(
      { kind: 'FULL', trigger: 'scheduled' },
      'system:api-v2-worker',
    );
    await this.sync.drain();
    const row = (
      await this.pool.query<{ status: string; error_code: string | null }>(
        'SELECT status,error_code FROM catalog_sync_runs WHERE id=$1',
        [id],
      )
    ).rows[0];
    return row?.status === 'SUCCEEDED'
      ? { status: 'SUCCEEDED' as const, runId: id }
      : {
          status: 'REQUIRES_OWNER' as const,
          runId: id,
          errorCode: row?.error_code ?? 'CATALOG_SYNC_FAILED',
        };
  }

  async onApplicationShutdown() {
    await this.sync?.close();
    await this.pool?.end();
  }
}
