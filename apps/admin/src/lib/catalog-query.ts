export type SupplierFilter = 'ALL' | 'sumistore' | 'canboso' | 'vuavia' | 'nghienai' | 'lehai';
export type FilterTab =
  'ALL' | 'ACTIVE' | 'DISABLED' | 'IN_STOCK' | 'OUT_OF_STOCK' | 'UNPRICED' | 'ATTENTION';
export type SortField = 'default' | 'price_desc' | 'price_asc' | 'profit_desc' | 'stock_desc';
export type CatalogQueryState = {
  supplier: SupplierFilter;
  search: string;
  category: string;
  status: FilterTab;
  sort: SortField;
  page: number;
  limit: number;
};
export const defaultCatalogQuery: CatalogQueryState = {
  supplier: 'ALL',
  search: '',
  category: 'ALL',
  status: 'ALL',
  sort: 'default',
  page: 1,
  limit: 25,
};
export function parseCatalogQuery(query: string): CatalogQueryState {
  const p = new URLSearchParams(query);
  const integer = (key: string, fallback: number, max: number) => {
    const raw = p.get(key);
    if (!raw || !/^\d+$/.test(raw)) return fallback;
    const value = Number(raw);
    return Number.isSafeInteger(value) && value > 0 && value <= max ? value : fallback;
  };
  const supplier = p.get('supplier')?.toLowerCase();
  const status = p.get('status') ?? '';
  const sort = p.get('sort') ?? '';
  return {
    supplier:
      supplier === 'sumistore' ||
      supplier === 'canboso' ||
      supplier === 'vuavia' ||
      supplier === 'nghienai' ||
      supplier === 'lehai'
        ? supplier
        : 'ALL',
    search: (p.get('search') ?? '').slice(0, 200),
    category: p.get('category') || 'ALL',
    status: ['ACTIVE', 'DISABLED', 'IN_STOCK', 'OUT_OF_STOCK', 'UNPRICED', 'ATTENTION'].includes(
      status,
    )
      ? (status as FilterTab)
      : 'ALL',
    sort: ['price_desc', 'price_asc', 'profit_desc', 'stock_desc'].includes(sort)
      ? (sort as SortField)
      : 'default',
    page: integer('page', 1, 100000),
    limit: integer('limit', 25, 100),
  };
}
export function serializeCatalogQuery(q: CatalogQueryState): string {
  const p = new URLSearchParams();
  if (q.supplier !== 'ALL') p.set('supplier', q.supplier);
  if (q.search.trim()) p.set('search', q.search.trim());
  if (q.category !== 'ALL') p.set('category', q.category);
  if (q.status !== 'ALL') p.set('status', q.status);
  if (q.sort !== 'default') p.set('sort', q.sort);
  if (q.page > 1) p.set('page', String(q.page));
  if (q.limit !== 25) p.set('limit', String(q.limit));
  return p.toString();
}
