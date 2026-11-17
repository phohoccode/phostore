import {
  SupplierHttpError,
  type CatalogCategory,
  type CatalogProduct,
  type CatalogSource,
  type ProductQuery,
} from '@sumistore/sumistore';
import { CatalogError, type SyncInput, type SyncPolicy } from './sync-types.js';

export type SupplierSnapshot = {
  categories: CatalogCategory[];
  products: CatalogProduct[];
};

/** Supplier boundary: pagination, duplicate detection and schema checks live here. */
export class CatalogSupplierAdapter {
  constructor(
    private readonly source: CatalogSource,
    private readonly policy: Pick<SyncPolicy, 'batchSize' | 'maxPages'>,
  ) {}

  async balance(signal: AbortSignal): Promise<number> {
    const value = await this.source.balance(signal);
    if (!Number.isSafeInteger(value) || value < 0) throw new SupplierHttpError(0, 'invalid_schema');
    return value;
  }

  async snapshot(
    input: Exclude<SyncInput, { kind: 'BALANCE' }>,
    signal: AbortSignal,
    onPage?: (page: number, productsSeen: number, categoriesSeen: number) => Promise<void>,
  ): Promise<SupplierSnapshot> {
    const categories = await this.source.categories(signal);
    const categoryIds = new Set<string>();
    for (const category of categories) {
      if (categoryIds.has(category.externalId)) throw new CatalogError('DUPLICATE_EXTERNAL_ID');
      categoryIds.add(category.externalId);
    }
    const products: CatalogProduct[] = [];
    if (input.kind === 'PRODUCT') {
      products.push(await this.source.product(input.productId!, signal));
      return { categories, products };
    }
    let total: number | undefined;
    const ids = new Set<string>();
    let done = false;
    for (let page = 1; page <= this.policy.maxPages; page++) {
      signal.throwIfAborted();
      const query: ProductQuery = {
        page,
        limit: this.policy.batchSize,
        ...(input.search ? { search: input.search } : {}),
        ...(input.categoryId ? { categoryId: input.categoryId } : {}),
        ...(input.inStockOnly ? { inStockOnly: true } : {}),
      };
      const result = await this.source.products(query, signal);
      if (result.page !== page || result.limit !== this.policy.batchSize || (total !== undefined && total !== result.total))
        throw new CatalogError('PAGINATION_CHANGED');
      total = result.total;
      for (const product of result.products) {
        if (ids.has(product.externalId)) throw new CatalogError('DUPLICATE_EXTERNAL_ID');
        ids.add(product.externalId);
        products.push(product);
      }
      if (onPage) await onPage(page, products.length, categories.length);
      if (products.length > total) throw new CatalogError('PAGINATION_CHANGED');
      if (products.length === total) { done = true; break; }
      if (result.products.length !== this.policy.batchSize) throw new CatalogError('INCOMPLETE_PAGE');
    }
    if (!done) throw new CatalogError('PAGE_LIMIT_REACHED');
    return { categories, products };
  }
}
