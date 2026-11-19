import type {
  CatalogWalletDto,
  CanbosoWalletSnapshot,
  VuaviaReadSnapshot,
} from '@sumistore/contracts';
import {
  toSumiStoreWalletViewModel,
  toCanbosoWalletViewModel,
  toVuaviaWalletViewModel,
  type SupplierWalletViewModel,
} from './supplier-wallet';
import { formatCurrencyDecimal } from './decimal-formatter';
import { formatCurrencyVnd } from './formatters';

function decimal(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const amount = String(value).trim();
  return /^\d+(?:\.\d+)?$/.test(amount) ? amount : null;
}

function projectVnd(view: SupplierWalletViewModel, rawAmount: unknown, threshold: number | null) {
  const amount = view.configured ? decimal(rawAmount) : null;
  const zero = amount !== null && /^0+(?:\.0+)?$/.test(amount);
  // Compare the integer portion exactly; balances can exceed JS safe integer precision.
  const below =
    amount !== null && threshold !== null && BigInt(amount.split('.')[0]!) < BigInt(threshold);
  const result: SupplierWalletViewModel = {
    ...view,
    hasData: amount !== null,
    primaryCurrency: 'VND',
    primaryAmountLabel: 'Số dư khả dụng',
    primaryAmountFormatted: formatCurrencyDecimal(amount, 'VND'),
    isPrimaryZero: zero,
    assets: [],
    usdRateInfo: null,
    threshold:
      threshold === null
        ? null
        : {
            thresholdVnd: threshold,
            thresholdCurrency: 'VND',
            formattedThreshold: formatCurrencyVnd(threshold),
            isBelowThreshold: below,
          },
  };
  if (!view.configured || view.isAuthError || view.isRateLimited) return result;
  if (view.errorMessage || view.isStale) {
    result.statusLabel =
      amount !== null ? 'Dữ liệu cũ' : view.errorMessage ? 'Lỗi kết nối' : 'Chưa có dữ liệu';
    result.statusTone = amount !== null ? 'warning' : view.errorMessage ? 'danger' : 'neutral';
  } else if (amount === null) {
    result.statusLabel = 'Chưa có số dư VND';
    result.statusTone = 'neutral';
  } else if (view.statusLabel === 'Chưa xác minh') {
    result.statusLabel = view.statusLabel;
    result.statusTone = 'neutral';
  } else {
    result.statusLabel = zero ? 'Hết số dư' : below ? 'Sắp hết tiền' : 'Hoạt động';
    result.statusTone = zero ? 'danger' : below ? 'warning' : 'success';
  }
  return result;
}

/** VND display policy only. Never converts FX or changes supplier purchase money. */
export function supplierWalletsVnd(input: {
  sumi: CatalogWalletDto | null;
  canboso: CanbosoWalletSnapshot | null;
  vuavia: VuaviaReadSnapshot | null;
  errors?: { sumi?: string | null; canboso?: string | null; vuavia?: string | null };
}) {
  const configuredThreshold = input.sumi?.lowBalanceThresholdVnd;
  const threshold =
    typeof configuredThreshold === 'number' &&
    Number.isSafeInteger(configuredThreshold) &&
    configuredThreshold >= 0
      ? configuredThreshold
      : null;
  const canboso = input.canboso?.data;
  const canbosoVnd =
    canboso?.balanceVnd ?? (canboso?.money.currency === 'VND' ? canboso.money.amount : null);
  const rawVuavia = input.vuavia?.data;
  const vuaviaMoney =
    rawVuavia && typeof rawVuavia === 'object' && 'money' in rawVuavia ? rawVuavia.money : null;
  const vuaviaVnd =
    vuaviaMoney &&
    typeof vuaviaMoney === 'object' &&
    'currency' in vuaviaMoney &&
    vuaviaMoney.currency === 'VND' &&
    'amount' in vuaviaMoney
      ? vuaviaMoney.amount
      : null;
  const sumiView = toSumiStoreWalletViewModel(input.sumi, input.errors?.sumi);
  if (input.sumi?.freshness === 'STALE') sumiView.isStale = true;
  return {
    thresholdVnd: threshold,
    sumi: projectVnd(sumiView, input.sumi?.supplierBalanceVnd, threshold),
    canboso: projectVnd(
      toCanbosoWalletViewModel(input.canboso, input.errors?.canboso),
      canbosoVnd,
      threshold,
    ),
    vuavia: projectVnd(
      toVuaviaWalletViewModel(input.vuavia, input.errors?.vuavia),
      vuaviaVnd,
      threshold,
    ),
  };
}
