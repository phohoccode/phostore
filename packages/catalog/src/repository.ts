import type { Pool } from 'pg';
import type { CatalogSupplierId } from '@sumistore/contracts';
import { CatalogOffers } from './offers.js';
import { CatalogAdminRead } from './catalog-admin-read.js';
import { PublicCatalogRead } from './public-catalog-read.js';
import { CatalogProductWrite } from './catalog-product-write.js';
import { CatalogOperationsRead } from './catalog-operations-read.js';
import { CatalogSupplierRegistry } from './catalog-supplier-registry.js';
import { PublicCatalogTraffic } from './public-catalog-traffic.js';
import type { CatalogPolicy } from './catalog-product-model.js';

// Keep existing direct imports and package exports compatible.
export * from './catalog-contracts.js';
export { CatalogPublishValidationError, type CatalogPolicy } from './catalog-product-model.js';

/** Compatibility facade. Query, mutation and operational components own their own responsibilities. */
export class CatalogRepository {
  readonly offers: CatalogOffers;
  private readonly adminRead: CatalogAdminRead;
  private readonly publicRead: PublicCatalogRead;
  private readonly productWrite: CatalogProductWrite;
  private readonly operationalRead: CatalogOperationsRead;
  private readonly supplierRegistry: CatalogSupplierRegistry;
  private readonly publicTraffic: PublicCatalogTraffic;

  readonly catalogCachePolicy: readonly number[];

  constructor(private readonly pool: Pool, policy: CatalogPolicy) {
    this.catalogCachePolicy = [policy.maxAgeSeconds, policy.minMarginBps, policy.costIncreaseHaltBps ?? 1000];
    this.offers = new CatalogOffers(pool, policy.maxAgeSeconds);
    this.supplierRegistry = new CatalogSupplierRegistry(pool);
    this.adminRead = new CatalogAdminRead(pool, policy, this.supplierRegistry);
    this.publicRead = new PublicCatalogRead(pool, policy);
    this.productWrite = new CatalogProductWrite(pool, policy);
    this.operationalRead = new CatalogOperationsRead(pool, policy);
    this.publicTraffic = new PublicCatalogTraffic(pool);
  }

  claimPublicCatalogRequest(ip: string) {
    return this.publicTraffic.claim(ip);
  }
  releasePublicCatalogRequest(token: string) {
    return this.publicTraffic.release(token);
  }
  async publicCatalogCacheRevision(): Promise<string | undefined> {
    try {
      const result = await this.pool.query<{ revision: string }>(
        'SELECT revision::text FROM catalog_cache_revision WHERE singleton',
      );
      return result.rows[0]?.revision;
    } catch {
      return undefined;
    }
  }
  knownSupplierIds() {
    return this.supplierRegistry.knownSupplierIds();
  }
  supplierKnown(id: CatalogSupplierId) {
    return this.supplierRegistry.supplierKnown(id);
  }
  requireKnownSupplier(id: CatalogSupplierId) {
    return this.supplierRegistry.requireKnownSupplier(id);
  }
  list(input: unknown) {
    return this.adminRead.list(input);
  }
  stats(input: unknown = {}) {
    return this.adminRead.stats(input);
  }
  detail(id: string) {
    return this.adminRead.detail(id);
  }
  categories(input: unknown = {}) {
    return this.adminRead.categories(input);
  }
  publicCategories(executor?: Pick<Pool, 'query'>) {
    return this.publicRead.categories(executor);
  }
  publicList(input: unknown, executor?: Pick<Pool, 'query'>) {
    return this.publicRead.list(input, executor);
  }
  publicDetail(slug: string) {
    return this.publicRead.detail(slug);
  }
  publicHome() {
    return this.publicRead.home();
  }
  update(id: string, input: unknown, actor: string) {
    return this.productWrite.update(id, input, actor);
  }
  wallet() {
    return this.operationalRead.wallet();
  }
  runs(id?: string, excludeBalance = false) {
    return this.operationalRead.runs(id, excludeBalance);
  }
  health() {
    return this.operationalRead.health();
  }
}
