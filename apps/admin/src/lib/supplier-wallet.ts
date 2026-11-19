import type {
  CatalogWalletDto,
  CanbosoWalletSnapshot,
  VuaviaReadSnapshot,
} from '@sumistore/contracts';
import type { AdminWalletInfo } from '@/types/dashboard-view';
import { friendlyError } from './admin-feedback';
import { formatCurrencyVnd, formatDateTimeVi } from './formatters';
import { formatCurrencyDecimal } from './decimal-formatter';

export type SupplierWalletStatusTone = 'success' | 'warning' | 'danger' | 'neutral';
export interface SupplierWalletAssetItem {
  key: string;
  label: string;
  displayValue: string;
  subLabel?: string;
}
export interface SupplierWalletThresholdInfo {
  thresholdVnd?: number;
  thresholdAmount?: number | string;
  thresholdCurrency?: string;
  formattedThreshold: string;
  isBelowThreshold: boolean;
  explanation?: string;
}
export interface SupplierWalletOptions {
  thresholdVnd?: number | null;
}
/** @deprecated Operational policy is VND only. */
export type CanbosoWalletOptions = SupplierWalletOptions;
export interface SupplierWalletViewModel {
  supplierId: 'sumistore' | 'canboso' | 'vuavia' | string;
  supplierName: string;
  supplierSubtitle?: string;
  supplierTitle: string;
  configured: boolean;
  hasData: boolean;
  statusLabel: string;
  statusTone: SupplierWalletStatusTone;
  statusDescription?: string;
  isStale: boolean;
  primaryAmountFormatted: string | null;
  primaryAmountLabel: string;
  primaryCurrency?: string;
  isPrimaryZero: boolean;
  fetchedAtFormatted: string | null;
  lastAttemptAtFormatted: string | null;
  supplierUpdatedAtFormatted: string | null;
  threshold: SupplierWalletThresholdInfo | null;
  assets: SupplierWalletAssetItem[];
  usdRateInfo: { rateFormatted: string; label: string; sourceNote: string } | null;
  errorCode: string | null;
  errorMessage: string | null;
  isAuthError: boolean;
  isRateLimited: boolean;
  refreshAvailableAt: string | null;
  externalUrl: string | null;
  externalUrlLabel: string | null;
  disclaimer: string;
}
export function supplierWalletView(dto: CatalogWalletDto): AdminWalletInfo {
  return {
    supplierBalanceVnd: dto.supplierBalanceVnd,
    supplierBalanceCheckedAt: dto.supplierBalanceCheckedAt,
    lowBalanceThresholdVnd: dto.lowBalanceThresholdVnd,
    isLowBalance: dto.isLowBalance,
    balanceFreshness: dto.lastErrorCode
      ? dto.supplierBalanceVnd === null
        ? 'error'
        : 'stale'
      : dto.freshness === 'FRESH'
        ? 'fresh'
        : dto.freshness === 'STALE'
          ? 'stale'
          : 'unknown',
    lastKnownGoodBalanceVnd: dto.supplierBalanceVnd,
    errorNote: dto.lastErrorCode
      ? friendlyError({ code: dto.lastErrorCode, statusCode: 502 })
      : null,
    recentTransactions: [],
  };
}
export function walletThresholdVnd(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}
function vndAmount(value: unknown): string | null {
  if (typeof value === 'number' && (!Number.isSafeInteger(value) || value < 0)) return null;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const amount = String(value).trim();
  return amount.length <= 128 && /^\d+(?:\.\d+)?$/.test(amount) ? amount : null;
}
type OperationalWallet = {
  supplierId: string;
  supplierName: string;
  configured: boolean;
  amount: unknown;
  thresholdVnd?: number | null;
  freshness: 'FRESH' | 'STALE' | 'UNKNOWN';
  pending: boolean;
  errorCode: string | null;
  errorNote?: string | null;
  authCodes: readonly string[];
  rateCodes: readonly string[];
  missingCode?: string;
  fetchedAt?: string | null;
  lastAttemptAt?: string | null;
  updatedAt?: string | null;
  refreshAvailableAt?: string | null;
  externalUrl?: string | null;
};
/** Normalize first; all supplier states and thresholds use VND without FX conversions. */
function operationalWallet(input: OperationalWallet): SupplierWalletViewModel {
  const amount = input.configured ? vndAmount(input.amount) : null;
  const hasData = amount !== null;
  const zero = amount !== null && /^0+(?:\.0+)?$/.test(amount);
  const thresholdVnd = walletThresholdVnd(input.thresholdVnd);
  const below =
    amount !== null &&
    thresholdVnd !== null &&
    BigInt(amount.split('.')[0]!) < BigInt(thresholdVnd);
  const isAuthError = input.configured && input.authCodes.includes(input.errorCode ?? '');
  const isRateLimited = input.configured && input.rateCodes.includes(input.errorCode ?? '');
  const missing = input.errorCode === input.missingCode && !!input.missingCode;
  const errorMessage = !input.configured
    ? `Chưa cấu hình API Key ${input.supplierName} trên máy chủ.`
    : isAuthError
      ? 'Lỗi xác thực API Key đối tác trên máy chủ.'
      : isRateLimited
        ? 'Đối tác đang giới hạn tần suất. Hãy chờ rồi kiểm tra lại.'
        : input.errorNote ||
          (missing
            ? null
            : input.errorCode
              ? friendlyError({ code: input.errorCode, statusCode: 502 })
              : null);
  const isStale =
    input.configured &&
    (input.freshness === 'STALE' || isAuthError || isRateLimited || (hasData && !!errorMessage));
  let statusLabel: string;
  let statusTone: SupplierWalletStatusTone;
  if (!input.configured) {
    statusLabel = 'Chưa cấu hình';
    statusTone = 'neutral';
  } else if (isAuthError) {
    statusLabel = 'Lỗi xác thực';
    statusTone = 'danger';
  } else if (isRateLimited) {
    statusLabel = 'Giới hạn tần suất';
    statusTone = 'warning';
  } else if (hasData && (errorMessage || isStale)) {
    statusLabel = 'Dữ liệu cũ';
    statusTone = 'warning';
  } else if (errorMessage) {
    statusLabel = 'Lỗi kết nối';
    statusTone = 'danger';
  } else if (!hasData) {
    statusLabel = input.pending
      ? 'Đang kiểm tra...'
      : missing
        ? 'Chưa có bản ghi'
        : 'Chưa có số dư VND';
    statusTone = 'neutral';
  } else if (zero) {
    statusLabel = 'Hết số dư';
    statusTone = 'danger';
  } else if (below) {
    statusLabel = 'Sắp hết tiền';
    statusTone = 'warning';
  } else if (input.freshness !== 'FRESH') {
    statusLabel = 'Chưa xác minh';
    statusTone = 'neutral';
  } else {
    statusLabel = 'Hoạt động';
    statusTone = 'success';
  }
  return {
    supplierId: input.supplierId,
    supplierName: input.supplierName,
    supplierTitle: input.supplierName,
    configured: input.configured,
    hasData,
    statusLabel,
    statusTone,
    statusDescription: errorMessage ?? undefined,
    isStale,
    primaryAmountFormatted: formatCurrencyDecimal(amount, 'VND'),
    primaryAmountLabel: 'Số dư khả dụng',
    primaryCurrency: 'VND',
    isPrimaryZero: zero,
    fetchedAtFormatted: input.fetchedAt ? formatDateTimeVi(input.fetchedAt) : null,
    lastAttemptAtFormatted: input.lastAttemptAt ? formatDateTimeVi(input.lastAttemptAt) : null,
    supplierUpdatedAtFormatted: input.updatedAt ? formatDateTimeVi(input.updatedAt) : null,
    threshold:
      thresholdVnd === null
        ? null
        : {
            thresholdVnd,
            thresholdCurrency: 'VND',
            formattedThreshold: formatCurrencyVnd(thresholdVnd),
            isBelowThreshold: below,
          },
    assets: [],
    usdRateInfo: null,
    errorCode: input.errorCode,
    errorMessage,
    isAuthError,
    isRateLimited,
    refreshAvailableAt: input.refreshAvailableAt ?? null,
    externalUrl: input.externalUrl ?? null,
    externalUrlLabel: input.externalUrl ? 'Nạp tiền đối tác' : null,
    disclaimer: `Số dư ví ${input.supplierName} dùng đơn vị VND. Hiển thị số dư không thay đổi trạng thái bán hàng.`,
  };
}
export function toSumiStoreWalletViewModel(
  dto: CatalogWalletDto | null,
  errorNote?: string | null,
): SupplierWalletViewModel {
  return operationalWallet({
    supplierId: 'sumistore',
    supplierName: 'SumiStore',
    configured: dto?.configured !== false,
    amount: dto?.supplierBalanceVnd,
    thresholdVnd: dto?.lowBalanceThresholdVnd,
    freshness: dto?.freshness ?? 'UNKNOWN',
    pending: !dto,
    errorCode: dto?.lastErrorCode ?? null,
    errorNote,
    authCodes: ['SUPPLIER_UNAUTHORIZED', 'SUPPLIER_HTTP_403'],
    rateCodes: ['WALLET_REFRESH_RATE_LIMITED', 'SUPPLIER_HTTP_429'],
    fetchedAt: dto?.supplierBalanceCheckedAt,
    lastAttemptAt: dto?.lastAttemptAt,
    refreshAvailableAt: dto?.refreshAvailableAt,
    externalUrl: 'https://sumistore.me',
  });
}
export function toCanbosoWalletViewModel(
  snapshot: CanbosoWalletSnapshot | null,
  errorNote?: string | null,
  options?: SupplierWalletOptions,
): SupplierWalletViewModel {
  const data = snapshot?.data;
  return operationalWallet({
    supplierId: 'canboso',
    supplierName: 'CanBoSo',
    configured: snapshot?.configured !== false && snapshot?.error_code !== 'CANBOSO_NOT_CONFIGURED',
    amount: data?.balanceVnd ?? (data?.money.currency === 'VND' ? data.money.amount : null),
    thresholdVnd: options?.thresholdVnd,
    freshness: snapshot?.is_stale ? 'STALE' : snapshot?.fetched_at ? 'FRESH' : 'UNKNOWN',
    pending: !snapshot,
    errorCode: snapshot?.error_code ?? null,
    errorNote,
    missingCode: 'CANBOSO_SNAPSHOT_NOT_AVAILABLE',
    authCodes: ['CANBOSO_AUTH_FAILED', 'CANBOSO_FORBIDDEN'],
    rateCodes: ['CANBOSO_RATE_LIMITED', 'CANBOSO_REFRESH_COOLDOWN'],
    fetchedAt: snapshot?.fetched_at,
    lastAttemptAt: snapshot?.last_attempt_at,
    updatedAt: data?.updatedAt,
    refreshAvailableAt: snapshot?.refresh_available_at,
  });
}
export function toVuaviaWalletViewModel(
  snapshot: VuaviaReadSnapshot | null,
  errorNote?: string | null,
  options?: SupplierWalletOptions,
): SupplierWalletViewModel {
  const raw = snapshot?.data as {
    money?: { currency?: string; amount?: unknown };
    updatedAt?: string | null;
  } | null;
  const attemptedAt = snapshot?.last_attempt_at ? Date.parse(snapshot.last_attempt_at) : NaN;
  return operationalWallet({
    supplierId: 'vuavia',
    supplierName: 'Vuavia',
    configured: snapshot?.configured !== false && snapshot?.error_code !== 'VUAVIA_NOT_CONFIGURED',
    amount: raw?.money?.currency === 'VND' ? raw.money.amount : null,
    thresholdVnd: options?.thresholdVnd,
    freshness: snapshot?.is_stale ? 'STALE' : snapshot?.fetched_at ? 'FRESH' : 'UNKNOWN',
    pending: !snapshot,
    errorCode: snapshot?.error_code ?? null,
    errorNote,
    missingCode: 'VUAVIA_SNAPSHOT_NOT_AVAILABLE',
    authCodes: [
      'VUAVIA_AUTH_FAILED',
      'VUAVIA_FORBIDDEN',
      'SUPPLIER_UNAUTHORIZED',
      'SUPPLIER_HTTP_403',
    ],
    rateCodes: [
      'VUAVIA_RATE_LIMITED',
      'VUAVIA_REFRESH_COOLDOWN',
      'WALLET_REFRESH_RATE_LIMITED',
      'SUPPLIER_HTTP_429',
    ],
    fetchedAt: snapshot?.fetched_at,
    lastAttemptAt: snapshot?.last_attempt_at,
    updatedAt: raw?.updatedAt,
    refreshAvailableAt: Number.isFinite(attemptedAt)
      ? new Date(attemptedAt + 60000).toISOString()
      : null,
  });
}
