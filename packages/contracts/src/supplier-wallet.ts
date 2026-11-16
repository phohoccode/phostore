export type CanbosoWalletData = {
  supplierId: 'canboso' | string;
  money: { amount: string; currency: string };
  balanceVnd?: string | null;
  balanceUsd?: string | null;
  usdtBalance?: string | null;
  usdRate?: string | null;
  updatedAt: string | null;
};

export type CanbosoReadSnapshot<T> = {
  supplier_id: 'canboso';
  fetched_at: string | null;
  last_attempt_at: string | null;
  is_stale: boolean;
  error_code: string | null;
  configured?: boolean;
  refresh_available_at?: string | null;
  data: T | null;
};
export type CanbosoWalletSnapshot = CanbosoReadSnapshot<CanbosoWalletData>;
export type CanbosoReadResponse<T = unknown> = { snapshot: CanbosoReadSnapshot<T> };

/** Explicit domain wrapper used so the snapshot's own `data` cannot collide with ApiEnvelope.data. */
export type CanbosoWalletResponse = {
  snapshot: CanbosoWalletSnapshot;
};

/** Validate persisted/transported data before UI code may interpret freshness or money. */
export function isCanbosoWalletResponse(value: unknown): value is CanbosoWalletResponse {
  if (!value || typeof value !== 'object' || !('snapshot' in value)) return false;
  const s = value.snapshot;
  if (!s || typeof s !== 'object') return false;
  const r = s as Record<string, unknown>;
  const timestamp = (v: unknown) =>
    v === null || (typeof v === 'string' && Number.isFinite(Date.parse(v)));
  const decimal = (v: unknown) =>
    typeof v === 'string' && /^\d+(?:\.\d+)?$/.test(v) && v.length <= 128;
  if (
    r.supplier_id !== 'canboso' ||
    typeof r.is_stale !== 'boolean' ||
    !timestamp(r.fetched_at) ||
    !timestamp(r.last_attempt_at) ||
    !(r.configured === undefined || typeof r.configured === 'boolean') ||
    !(r.refresh_available_at === undefined || timestamp(r.refresh_available_at)) ||
    !(
      r.error_code === null ||
      (typeof r.error_code === 'string' && /^[A-Z0-9_]{1,80}$/.test(r.error_code))
    )
  )
    return false;
  if (r.data === null) return r.fetched_at === null && r.is_stale;
  if (!r.data || typeof r.data !== 'object' || r.fetched_at === null) return false;
  const d = r.data as Record<string, unknown>;
  const money = d.money as Record<string, unknown> | undefined;
  return (
    d.supplierId === 'canboso' &&
    !!money &&
    decimal(money.amount) &&
    typeof money.currency === 'string' &&
    money.currency.length > 0 &&
    money.currency.length <= 16 &&
    timestamp(d.updatedAt) &&
    ['balanceVnd', 'balanceUsd', 'usdtBalance', 'usdRate'].every(
      (key) => d[key] == null || decimal(d[key]),
    )
  );
}
