import type {
  CatalogReadSnapshot,
  CatalogWalletDto,
  CanbosoWalletSnapshot,
  VuaviaReadSnapshot,
} from '@sumistore/contracts';
import { SUPPLIER_OPERATIONAL_CURRENCY } from '@sumistore/contracts';
import {
  createSupplierWalletViewModel,
  walletTimestamp,
  type SupplierWalletInput,
  type SupplierWalletOptions,
} from './supplier-wallet-model';

type WalletSource = { supplierId: string; supplierName: string; errorPrefix: string };
const sumi: WalletSource = {
  supplierId: 'sumistore',
  supplierName: 'SumiStore',
  errorPrefix: 'SUPPLIER',
};
const canboso: WalletSource = {
  supplierId: 'canboso',
  supplierName: 'CanBoSo',
  errorPrefix: 'CANBOSO',
};
const vuavia: WalletSource = {
  supplierId: 'vuavia',
  supplierName: 'Vuavia',
  errorPrefix: 'VUAVIA',
};
const nghienai: WalletSource = {
  supplierId: 'nghienai',
  supplierName: 'NghienAI',
  errorPrefix: 'NGHIENAI',
};
const lehai: WalletSource = {
  supplierId: 'lehai',
  supplierName: 'LeHai Premium',
  errorPrefix: 'LEHAI',
};

function errorKind(code: string | null, prefix: string): SupplierWalletInput['errorKind'] {
  if (!code) return null;
  if (
    [
      'SUPPLIER_UNAUTHORIZED',
      'SUPPLIER_HTTP_403',
      `${prefix}_AUTH_FAILED`,
      `${prefix}_FORBIDDEN`,
    ].includes(code)
  )
    return 'auth';
  if (
    [
      'WALLET_REFRESH_RATE_LIMITED',
      'SUPPLIER_HTTP_429',
      `${prefix}_RATE_LIMITED`,
      `${prefix}_REFRESH_COOLDOWN`,
    ].includes(code)
  )
    return 'rate';
  return code === `${prefix}_SNAPSHOT_NOT_AVAILABLE` ? 'missing' : 'failure';
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Accept only money explicitly denominated in VND; never infer a currency or perform FX. */
function vndMoney(data: unknown): unknown {
  const money = record(record(data)?.money);
  return money?.currency === SUPPLIER_OPERATIONAL_CURRENCY ? money.amount : null;
}

type WalletSnapshot = CatalogReadSnapshot & {
  configured?: boolean;
  refresh_available_at?: string | null;
};
function snapshotInput(
  source: WalletSource,
  snapshot: WalletSnapshot | null,
  amountVnd: unknown,
  errorNote?: string | null,
  options?: SupplierWalletOptions,
): SupplierWalletInput {
  const code = snapshot?.error_code ?? null;
  return {
    supplierId: source.supplierId,
    supplierName: source.supplierName,
    configured: snapshot?.configured !== false && code !== `${source.errorPrefix}_NOT_CONFIGURED`,
    amountVnd,
    thresholdVnd: options?.thresholdVnd,
    freshness: snapshot?.is_stale
      ? 'STALE'
      : walletTimestamp(snapshot?.fetched_at)
        ? 'FRESH'
        : 'UNKNOWN',
    pending: !snapshot,
    errorCode: code,
    errorKind: errorKind(code, source.errorPrefix),
    errorNote,
    fetchedAt: snapshot?.fetched_at,
    refreshAvailableAt: snapshot?.refresh_available_at,
  };
}

export function toSumiStoreWalletViewModel(
  dto: CatalogWalletDto | null,
  errorNote?: string | null,
) {
  const code = dto?.lastErrorCode ?? null;
  return createSupplierWalletViewModel({
    supplierId: sumi.supplierId,
    supplierName: sumi.supplierName,
    configured: dto?.configured !== false,
    amountVnd: dto?.supplierBalanceVnd,
    thresholdVnd: dto?.lowBalanceThresholdVnd,
    freshness: dto?.freshness ?? 'UNKNOWN',
    pending: !dto,
    errorCode: code,
    errorKind: errorKind(code, sumi.errorPrefix),
    errorNote,
    fetchedAt: dto?.supplierBalanceCheckedAt,
    refreshAvailableAt: dto?.refreshAvailableAt,
  });
}

export function toCanbosoWalletViewModel(
  snapshot: CanbosoWalletSnapshot | null,
  errorNote?: string | null,
  options?: SupplierWalletOptions,
) {
  const amount = snapshot?.data?.balanceVnd ?? vndMoney(snapshot?.data);
  return createSupplierWalletViewModel(
    snapshotInput(canboso, snapshot, amount, errorNote, options),
  );
}

function toAttemptedSnapshotWalletViewModel(
  source: WalletSource,
  snapshot: WalletSnapshot | null,
  errorNote?: string | null,
  options?: SupplierWalletOptions,
) {
  const input = snapshotInput(source, snapshot, vndMoney(snapshot?.data), errorNote, options);
  // Read snapshots expose the last attempt, but not the cooldown deadline.
  const attemptedAt = walletTimestamp(snapshot?.last_attempt_at);
  const availableAt = attemptedAt ? new Date(Date.parse(attemptedAt) + 60_000) : null;
  input.refreshAvailableAt =
    availableAt && Number.isFinite(availableAt.getTime()) ? availableAt.toISOString() : null;
  return createSupplierWalletViewModel(input);
}

export function toVuaviaWalletViewModel(
  snapshot: VuaviaReadSnapshot | null,
  errorNote?: string | null,
  options?: SupplierWalletOptions,
) {
  return toAttemptedSnapshotWalletViewModel(vuavia, snapshot, errorNote, options);
}

export function toNghienaiWalletViewModel(
  snapshot: WalletSnapshot | null,
  errorNote?: string | null,
  options?: SupplierWalletOptions,
) {
  return toAttemptedSnapshotWalletViewModel(nghienai, snapshot, errorNote, options);
}

export function toLehaiWalletViewModel(
  snapshot: WalletSnapshot | null,
  errorNote?: string | null,
  options?: SupplierWalletOptions,
) {
  return toAttemptedSnapshotWalletViewModel(lehai, snapshot, errorNote, options);
}
