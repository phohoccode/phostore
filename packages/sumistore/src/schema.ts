import { z } from 'zod';
import { SupplierHttpError, type ProductQuery, type SumistoreClient } from './index.js';

const id = z
  .union([z.string().min(1).max(200), z.number().int().nonnegative().safe()])
  .transform(String);
const money = z.number().int().nonnegative().safe();
const category = z.object({ id, name: z.string().min(1).max(500) });
const product = z.object({
  product_id: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/),
  name: z.string().min(1).max(1000),
  description: z.string().max(100000).nullish(),
  category: category.nullable(),
  currency: z.literal('VND'),
  price: money,
  stock: z.number().int().nonnegative().max(2147483647).nullish(),
  is_available: z.boolean(),
});
const envelope = z.object({ success: z.literal(true), code: z.string() });
const page = envelope.extend({
  data: z.array(product).max(100),
  page: z.number().int().positive(),
  limit: z.number().int().positive().max(100),
  total: z.number().int().nonnegative().safe(),
  count: z.number().int().nonnegative(),
});
export type CatalogProduct = {
  externalId: string;
  title: string;
  description: string | null;
  categoryId: string | null;
  categoryName: string | null;
  costVnd: number;
  stockCount: number | null;
  stockStatus: 'IN_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN';
  active: boolean;
};
export type CatalogCategory = { externalId: string; name: string };
export type CatalogPage = {
  products: CatalogProduct[];
  page: number;
  limit: number;
  total: number;
};
export interface CatalogSource {
  products(query: ProductQuery, signal?: AbortSignal): Promise<CatalogPage>;
  product(id: string, signal?: AbortSignal): Promise<CatalogProduct>;
  categories(signal?: AbortSignal): Promise<CatalogCategory[]>;
  balance(signal?: AbortSignal): Promise<number>;
}
function parse<T extends z.ZodTypeAny>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new SupplierHttpError(0, 'invalid_schema');
  return result.data;
}
function normalize(value: z.infer<typeof product>): CatalogProduct {
  return {
    externalId: value.product_id,
    title: value.name,
    description: value.description ?? null,
    categoryId: value.category?.id ?? null,
    categoryName: value.category?.name ?? null,
    costVnd: value.price,
    stockCount: value.stock ?? null,
    stockStatus: value.stock == null ? 'UNKNOWN' : value.stock === 0 ? 'OUT_OF_STOCK' : 'IN_STOCK',
    active: value.is_available,
  };
}
export function parseProducts(value: unknown): CatalogPage {
  const result = parse(page, value);
  if (
    result.count !== result.data.length ||
    result.data.length > result.limit ||
    new Set(result.data.map((p) => p.product_id)).size !== result.data.length
  )
    throw new SupplierHttpError(0, 'invalid_pagination');
  return {
    products: result.data.map(normalize),
    page: result.page,
    limit: result.limit,
    total: result.total,
  };
}
export function parseProduct(value: unknown): CatalogProduct {
  return normalize(parse(envelope.extend({ data: product }), value).data);
}
export function parseCategories(value: unknown): CatalogCategory[] {
  const rows = parse(
    envelope.extend({ data: z.array(category), count: z.number().int().nonnegative() }),
    value,
  );
  if (
    rows.count !== rows.data.length ||
    new Set(rows.data.map((c) => c.id)).size !== rows.data.length
  )
    throw new SupplierHttpError(0, 'invalid_schema');
  return rows.data.map((c) => ({ externalId: c.id, name: c.name }));
}
export function parseBalance(value: unknown): number {
  return parse(
    envelope.extend({
      code: z.literal('PARTNER_BALANCE_OK'),
      data: z.object({ currency: z.literal('VND'), balance: money }),
    }),
    value,
  ).data.balance;
}
export class LiveCatalogSource implements CatalogSource {
  constructor(private readonly client: SumistoreClient) {}
  async products(query: ProductQuery, signal?: AbortSignal): Promise<CatalogPage> {
    return parseProducts(await this.client.products(query, signal));
  }
  async product(id: string, signal?: AbortSignal): Promise<CatalogProduct> {
    const result = parseProduct(await this.client.product(id, signal));
    if (result.externalId !== id) throw new SupplierHttpError(0, 'product_id_mismatch');
    return result;
  }
  async categories(signal?: AbortSignal): Promise<CatalogCategory[]> {
    return parseCategories(await this.client.categories(signal));
  }
  async balance(signal?: AbortSignal): Promise<number> {
    return parseBalance(await this.client.balance(signal));
  }
}
