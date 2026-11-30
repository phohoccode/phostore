import { SUPPLIER_OPERATIONAL_CURRENCY, type CatalogSupplierId } from '@sumistore/contracts';
import { friendlyError } from './admin-feedback';
import { formatCurrencyVnd, formatDateTimeVi } from './formatters';
import { formatCurrencyDecimal } from './decimal-formatter';

export type SupplierWalletStatusTone = 'success' | 'warning' | 'danger' | 'neutral';
export interface SupplierWalletThresholdInfo {
  thresholdVnd: number;
  formattedThreshold: string;
  isBelowThreshold: boolean;
}
export interface SupplierWalletOptions {
  thresholdVnd?: number | null;
}
/** VND-only UI model. Raw vendor money and asset breakdowns stay outside the presentation layer. */
export interface SupplierWalletViewModel {
  supplierId: CatalogSupplierId;
  supplierName: string;
  configured: boolean;
  hasData: boolean;
  statusLabel: string;
  statusTone: SupplierWalletStatusTone;
  statusDescription?: string;
  isStale: boolean;
  isReady: boolean;
  primaryAmountFormatted: string | null;
  primaryAmountLabel: 'Số dư khả dụng';
  isPrimaryZero: boolean;
  fetchedAtFormatted: string | null;
  threshold: SupplierWalletThresholdInfo | null;
  errorCode: string | null;
  errorMessage: string | null;
  isAuthError: boolean;
  isRateLimited: boolean;
  refreshAvailableAt: string | null;
}

export function walletTimestamp(value: unknown): string | null {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null;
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
export type SupplierWalletInput = {
  supplierId: string;
  supplierName: string;
  configured: boolean;
  amountVnd: unknown;
  thresholdVnd?: number | null;
  freshness: 'FRESH' | 'STALE' | 'UNKNOWN';
  pending: boolean;
  errorCode: string | null;
  errorNote?: string | null;
  errorKind: 'auth' | 'rate' | 'missing' | 'failure' | null;
  fetchedAt?: string | null;
  refreshAvailableAt?: string | null;
};
/** Normalize first; all supplier states and thresholds use VND without FX conversions. */
export function createSupplierWalletViewModel(input: SupplierWalletInput): SupplierWalletViewModel {
  const amount = input.configured ? vndAmount(input.amountVnd) : null;
  const hasData = amount !== null;
  const fetchedAt = walletTimestamp(input.fetchedAt);
  const zero = amount !== null && /^0+(?:\.0+)?$/.test(amount);
  const thresholdVnd = walletThresholdVnd(input.thresholdVnd);
  const below =
    amount !== null &&
    thresholdVnd !== null &&
    BigInt(amount.split('.')[0]!) < BigInt(thresholdVnd);
  const isAuthError = input.configured && input.errorKind === 'auth';
  const isRateLimited = input.configured && input.errorKind === 'rate';
  const missing = input.errorKind === 'missing';
  const errorMessage = !input.configured
    ? `Chưa cấu hình kết nối ${input.supplierName} trên máy chủ.`
    : isAuthError
      ? 'Lỗi xác thực khóa kết nối đối tác trên máy chủ.'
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
  } else if (input.freshness !== 'FRESH' || !fetchedAt) {
    statusLabel = 'Chưa cập nhật';
    statusTone = 'neutral';
  } else {
    statusLabel = 'Hoạt động';
    statusTone = 'success';
  }
  return {
    supplierId: input.supplierId,
    supplierName: input.supplierName,
    configured: input.configured,
    hasData,
    statusLabel,
    statusTone,
    isReady: statusTone === 'success',
    statusDescription: errorMessage ?? undefined,
    isStale,
    primaryAmountFormatted: formatCurrencyDecimal(amount, SUPPLIER_OPERATIONAL_CURRENCY),
    primaryAmountLabel: 'Số dư khả dụng',
    isPrimaryZero: zero,
    fetchedAtFormatted: fetchedAt ? formatDateTimeVi(fetchedAt) : null,
    threshold:
      thresholdVnd === null
        ? null
        : {
            thresholdVnd,
            formattedThreshold: formatCurrencyVnd(thresholdVnd),
            isBelowThreshold: below,
          },
    errorCode: input.errorCode,
    errorMessage,
    isAuthError,
    isRateLimited,
    refreshAvailableAt: walletTimestamp(input.refreshAvailableAt),
  };
}
