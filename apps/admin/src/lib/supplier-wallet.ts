import type { CatalogWalletDto, CanbosoWalletSnapshot, VuaviaReadSnapshot } from '@sumistore/contracts';
import type { AdminWalletInfo } from '@/types/dashboard-view';
import { friendlyError } from './admin-feedback';
import { formatCurrencyVnd, formatDateTimeVi } from './formatters';
import { formatDecimalAmount, formatCurrencyDecimal } from './decimal-formatter';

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

export interface CanbosoWalletOptions {
  thresholdVnd?: number;
  thresholdUsdt?: number;
  thresholdUsd?: number;
}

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
  usdRateInfo: {
    rateFormatted: string;
    label: string;
    sourceNote: string;
  } | null;
  errorCode: string | null;
  errorMessage: string | null;
  isAuthError: boolean;
  isRateLimited: boolean;
  refreshAvailableAt: string | null;
  externalUrl: string | null;
  externalUrlLabel: string | null;
  disclaimer: string;
}

/**
 * Legacy projection maintained for backwards compatibility with existing consumers.
 */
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

/**
 * Normalized ViewModel for SumiStore Wallet.
 * Respects backend policy threshold, never hardcodes 100k, and supports null/stale retention.
 */
export function toSumiStoreWalletViewModel(
  dto: CatalogWalletDto | null,
  errorNote?: string | null,
): SupplierWalletViewModel {
  const disclaimer =
    'Số dư ví SumiStore được PhoStore sử dụng để tự động mua tài khoản số khi có đơn hàng từ Website hoặc Telegram Bot.';

  if (!dto) {
    return {
      supplierId: 'sumistore',
      supplierName: 'SumiStore',
      supplierTitle: 'SumiStore',
      configured: true,
      hasData: false,
      statusLabel: errorNote ? 'Lỗi kết nối' : 'Đang kiểm tra...',
      statusTone: errorNote ? 'danger' : 'neutral',
      statusDescription: errorNote ?? undefined,
      isStale: false,
      primaryAmountFormatted: null,
      primaryAmountLabel: 'Số dư khả dụng',
      isPrimaryZero: false,
      fetchedAtFormatted: null,
      lastAttemptAtFormatted: null,
      supplierUpdatedAtFormatted: null,
      threshold: null,
      assets: [],
      usdRateInfo: null,
      errorCode: null,
      errorMessage: errorNote ?? null,
      isAuthError: false,
      isRateLimited: false,
      refreshAvailableAt: null,
      externalUrl: 'https://sumistore.me',
      externalUrlLabel: 'Nạp tiền đối tác',
      disclaimer,
    };
  }

  const isConfigured = dto.configured !== false;
  if (!isConfigured) {
    return {
      supplierId: 'sumistore',
      supplierName: 'SumiStore',
      supplierTitle: 'SumiStore',
      configured: false,
      hasData: false,
      statusLabel: 'Chưa cấu hình',
      statusTone: 'neutral',
      statusDescription: 'Chưa cấu hình thông tin xác thực SumiStore trên máy chủ',
      isStale: false,
      primaryAmountFormatted: null,
      primaryAmountLabel: 'Số dư khả dụng',
      isPrimaryZero: false,
      fetchedAtFormatted: null,
      lastAttemptAtFormatted: dto.lastAttemptAt ? formatDateTimeVi(dto.lastAttemptAt) : null,
      supplierUpdatedAtFormatted: null,
      threshold: null,
      assets: [],
      usdRateInfo: null,
      errorCode: dto.lastErrorCode,
      errorMessage: 'Chưa cấu hình API Key SumiStore trên máy chủ.',
      isAuthError: false,
      isRateLimited: false,
      refreshAvailableAt: dto.refreshAvailableAt ?? null,
      externalUrl: 'https://sumistore.me',
      externalUrlLabel: 'Nạp tiền đối tác',
      disclaimer,
    };
  }

  const hasData = dto.supplierBalanceVnd !== null;
  const isPrimaryZero = dto.supplierBalanceVnd === 0;
  const thresholdVnd = dto.lowBalanceThresholdVnd;
  const isBelowThreshold =
    hasData &&
    (dto.isLowBalance === true || (thresholdVnd > 0 && dto.supplierBalanceVnd! < thresholdVnd));

  const effectiveError =
    errorNote || (dto.lastErrorCode ? friendlyError({ code: dto.lastErrorCode, statusCode: 502 }) : null);

  let statusLabel: string;
  let statusTone: SupplierWalletStatusTone;
  let isStale = false;

  if (effectiveError) {
    if (hasData) {
      statusLabel = 'Dữ liệu cũ';
      statusTone = 'warning';
      isStale = true;
    } else {
      statusLabel = 'Lỗi kết nối';
      statusTone = 'danger';
    }
  } else if (!hasData) {
    statusLabel = 'Chưa có bản ghi';
    statusTone = 'neutral';
  } else if (isPrimaryZero) {
    statusLabel = 'Hết số dư';
    statusTone = 'danger';
  } else if (isBelowThreshold) {
    statusLabel = 'Sắp hết tiền';
    statusTone = 'warning';
  } else if (dto.freshness === 'FRESH') {
    statusLabel = 'Hoạt động';
    statusTone = 'success';
  } else if (dto.freshness === 'STALE') {
    statusLabel = 'Dữ liệu cũ';
    statusTone = 'warning';
    isStale = true;
  } else {
    statusLabel = 'Chưa xác minh';
    statusTone = 'neutral';
  }

  const primaryAmountLabel = 'Số dư khả dụng';

  return {
    supplierId: 'sumistore',
    supplierName: 'SumiStore',
    supplierTitle: 'SumiStore',
    configured: true,
    hasData,
    statusLabel,
    statusTone,
    statusDescription: effectiveError ?? undefined,
    isStale,
    primaryAmountFormatted: hasData ? formatCurrencyVnd(dto.supplierBalanceVnd) : null,
    primaryAmountLabel,
    primaryCurrency: 'VND',
    isPrimaryZero,
    fetchedAtFormatted: dto.supplierBalanceCheckedAt ? formatDateTimeVi(dto.supplierBalanceCheckedAt) : null,
    lastAttemptAtFormatted: dto.lastAttemptAt ? formatDateTimeVi(dto.lastAttemptAt) : null,
    supplierUpdatedAtFormatted: null,
    threshold: {
      thresholdVnd,
      formattedThreshold: formatCurrencyVnd(thresholdVnd),
      isBelowThreshold,
      explanation: isBelowThreshold
        ? `Dưới ngưỡng an toàn ${formatCurrencyVnd(thresholdVnd)}`
        : `Ngưỡng cảnh báo: ${formatCurrencyVnd(thresholdVnd)}`,
    },
    assets: [],
    usdRateInfo: null,
    errorCode: dto.lastErrorCode,
    errorMessage: effectiveError,
    isAuthError: dto.lastErrorCode === 'SUPPLIER_UNAUTHORIZED' || dto.lastErrorCode === 'SUPPLIER_HTTP_403',
    isRateLimited: dto.lastErrorCode === 'WALLET_REFRESH_RATE_LIMITED' || dto.lastErrorCode === 'SUPPLIER_HTTP_429',
    refreshAvailableAt: dto.refreshAvailableAt ?? null,
    externalUrl: 'https://sumistore.me',
    externalUrlLabel: 'Nạp tiền đối tác',
    disclaimer,
  };
}

/**
 * Normalized ViewModel for CanBoSo Wallet.
 * Preserves extreme decimal string precision, handles multi-asset breakdown,
 * separates supplier 503 auth errors, and enforces NO synthetic conversions.
 */
export function toCanbosoWalletViewModel(
  snapshot: CanbosoWalletSnapshot | null,
  errorNote?: string | null,
  options?: CanbosoWalletOptions,
): SupplierWalletViewModel {
  const disclaimer =
    'Số dư ví CanBoSo được PhoStore sử dụng để điều phối đơn hàng tự động từ Website và Telegram Bot.';

  if (!snapshot) {
    return {
      supplierId: 'canboso',
      supplierName: 'CanBoSo',
      supplierSubtitle: 'Buyer API 2.2.0',
      supplierTitle: 'CanBoSo',
      configured: true,
      hasData: false,
      statusLabel: errorNote ? 'Lỗi kết nối' : 'Đang kiểm tra...',
      statusTone: errorNote ? 'danger' : 'neutral',
      statusDescription: errorNote ?? undefined,
      isStale: false,
      primaryAmountFormatted: null,
      primaryAmountLabel: 'Số dư khả dụng',
      isPrimaryZero: false,
      fetchedAtFormatted: null,
      lastAttemptAtFormatted: null,
      supplierUpdatedAtFormatted: null,
      threshold: null,
      assets: [],
      usdRateInfo: null,
      errorCode: null,
      errorMessage: errorNote ?? null,
      isAuthError: false,
      isRateLimited: false,
      refreshAvailableAt: null,
      externalUrl: null,
      externalUrlLabel: null,
      disclaimer,
    };
  }

  const isConfigured = snapshot.configured !== false && snapshot.error_code !== 'CANBOSO_NOT_CONFIGURED';
  if (!isConfigured) {
    return {
      supplierId: 'canboso',
      supplierName: 'CanBoSo',
      supplierSubtitle: 'Buyer API 2.2.0',
      supplierTitle: 'CanBoSo',
      configured: false,
      hasData: false,
      statusLabel: 'Chưa cấu hình',
      statusTone: 'neutral',
      statusDescription: 'Chưa cấu hình API Key đối tác CanBoSo trên máy chủ',
      isStale: false,
      primaryAmountFormatted: null,
      primaryAmountLabel: 'Số dư khả dụng',
      isPrimaryZero: false,
      fetchedAtFormatted: null,
      lastAttemptAtFormatted: snapshot.last_attempt_at ? formatDateTimeVi(snapshot.last_attempt_at) : null,
      supplierUpdatedAtFormatted: null,
      threshold: null,
      assets: [],
      usdRateInfo: null,
      errorCode: snapshot.error_code,
      errorMessage: 'Chưa cấu hình API Key đối tác CanBoSo trên máy chủ (`CANBOSO_API_KEY`).',
      isAuthError: false,
      isRateLimited: false,
      refreshAvailableAt: snapshot.refresh_available_at ?? null,
      externalUrl: null,
      externalUrlLabel: null,
      disclaimer,
    };
  }

  const hasData = snapshot.data !== null && Boolean(snapshot.data.money?.amount);
  const data = snapshot.data;

  // Handle supplier auth errors (HTTP 503)
  const isAuthError =
    snapshot.error_code === 'CANBOSO_AUTH_FAILED' || snapshot.error_code === 'CANBOSO_FORBIDDEN';
  const isRateLimited =
    snapshot.error_code === 'CANBOSO_RATE_LIMITED' ||
    snapshot.error_code === 'CANBOSO_REFRESH_COOLDOWN';

  let effectiveError: string | null = null;
  if (isAuthError) {
    effectiveError =
      'Lỗi xác thực API Key trên máy chủ (HTTP 503). Cần kiểm tra cấu hình máy chủ và khởi động lại runtime.';
  } else if (isRateLimited) {
    effectiveError =
      'CanBoSo đang giới hạn tần suất (429). Hệ thống tự động chờ cooldown.';
  } else if (snapshot.error_code === 'CANBOSO_SNAPSHOT_NOT_AVAILABLE') {
    effectiveError = 'Chưa có snapshot số dư. Nhấn kiểm tra để đồng bộ lần đầu.';
  } else if (snapshot.error_code) {
    effectiveError = friendlyError({ code: snapshot.error_code, statusCode: 503 });
  } else if (errorNote) {
    effectiveError = errorNote;
  }

  // Format primary balance decimal string with complete precision
  let primaryAmountFormatted: string | null = null;
  let isPrimaryZero = false;
  if (hasData && data?.money) {
    primaryAmountFormatted = formatCurrencyDecimal(data.money.amount, data.money.currency);
    isPrimaryZero = data.money.amount === '0' || data.money.amount === '0.0';
  }

  // Extract optional multi-asset breakdown (ONLY if present in snapshot!)
  const assets: SupplierWalletAssetItem[] = [];
  if (data?.balanceVnd != null) {
    const vndFmt = formatDecimalAmount(data.balanceVnd);
    if (vndFmt !== null) {
      assets.push({
        key: 'vnd',
        label: 'VND',
        displayValue: `${vndFmt} ₫`,
      });
    }
  }
  if (data?.balanceUsd != null) {
    const usdFmt = formatDecimalAmount(data.balanceUsd);
    if (usdFmt !== null) {
      assets.push({
        key: 'usd',
        label: 'USD',
        displayValue: `$${usdFmt}`,
      });
    }
  }
  if (data?.usdtBalance != null) {
    const usdtFmt = formatDecimalAmount(data.usdtBalance);
    if (usdtFmt !== null) {
      assets.push({
        key: 'usdt',
        label: 'USDT',
        displayValue: `${usdtFmt} USDT`,
      });
    }
  }

  // Threshold determination for CanBoSo based on primary currency or explicit VND/USDT balance
  let threshold: SupplierWalletThresholdInfo | null = null;
  const currUpper = data?.money?.currency ? data.money.currency.toUpperCase() : '';
  const numAmount = data?.money?.amount ? Number(data.money.amount) : NaN;

  const secVnd = data?.balanceVnd != null ? Number(data.balanceVnd) : NaN;
  const secUsdt = data?.usdtBalance != null ? Number(data.usdtBalance) : NaN;
  const secUsd = data?.balanceUsd != null ? Number(data.balanceUsd) : NaN;

  if (currUpper === 'VND' || (currUpper === '' && Number.isFinite(secVnd))) {
    const targetVnd = options?.thresholdVnd ?? 100_000;
    const effectiveVnd = currUpper === 'VND' ? numAmount : secVnd;
    const hasSufficientSecAsset =
      (Number.isFinite(secUsdt) && secUsdt >= (options?.thresholdUsdt ?? 5)) ||
      (Number.isFinite(secUsd) && secUsd >= (options?.thresholdUsd ?? 5));
    const isBelow =
      Number.isFinite(effectiveVnd) && effectiveVnd < targetVnd && !hasSufficientSecAsset;
    threshold = {
      thresholdVnd: targetVnd,
      thresholdAmount: targetVnd,
      thresholdCurrency: 'VND',
      formattedThreshold: formatCurrencyVnd(targetVnd),
      isBelowThreshold: isBelow,
      explanation: isBelow
        ? `Dưới ngưỡng an toàn ${formatCurrencyVnd(targetVnd)}`
        : `Ngưỡng cảnh báo: ${formatCurrencyVnd(targetVnd)}`,
    };
  } else if (currUpper === 'USDT' || (currUpper === '' && Number.isFinite(secUsdt))) {
    const targetUsdt = options?.thresholdUsdt ?? 5;
    const effectiveUsdt = currUpper === 'USDT' ? numAmount : secUsdt;
    const hasSufficientSecAsset =
      (Number.isFinite(secVnd) && secVnd >= (options?.thresholdVnd ?? 100_000)) ||
      (Number.isFinite(secUsd) && secUsd >= (options?.thresholdUsd ?? 5));
    const isBelow =
      Number.isFinite(effectiveUsdt) && effectiveUsdt < targetUsdt && !hasSufficientSecAsset;
    threshold = {
      thresholdAmount: targetUsdt,
      thresholdCurrency: 'USDT',
      formattedThreshold: `${targetUsdt} USDT`,
      isBelowThreshold: isBelow,
      explanation: isBelow
        ? `Dưới ngưỡng an toàn ${targetUsdt} USDT`
        : `Ngưỡng cảnh báo: ${targetUsdt} USDT`,
    };
  } else if (currUpper === 'USD') {
    const targetUsd = options?.thresholdUsd ?? 5;
    const hasSufficientSecAsset =
      (Number.isFinite(secVnd) && secVnd >= (options?.thresholdVnd ?? 100_000)) ||
      (Number.isFinite(secUsdt) && secUsdt >= (options?.thresholdUsdt ?? 5));
    const isBelow = Number.isFinite(numAmount) && numAmount < targetUsd && !hasSufficientSecAsset;
    threshold = {
      thresholdAmount: targetUsd,
      thresholdCurrency: 'USD',
      formattedThreshold: `$${targetUsd}`,
      isBelowThreshold: isBelow,
      explanation: isBelow
        ? `Dưới ngưỡng an toàn $${targetUsd}`
        : `Ngưỡng cảnh báo: $${targetUsd}`,
    };
  }

  let statusLabel: string;
  let statusTone: SupplierWalletStatusTone;
  let isStale = snapshot.is_stale;

  if (isAuthError) {
    statusLabel = 'Lỗi xác thực';
    statusTone = 'danger';
    isStale = true;
  } else if (isRateLimited) {
    statusLabel = 'Giới hạn tần suất';
    statusTone = 'warning';
    isStale = true;
  } else if (!hasData) {
    if (snapshot.error_code === 'CANBOSO_SNAPSHOT_NOT_AVAILABLE') {
      statusLabel = 'Chưa có bản ghi';
      statusTone = 'neutral';
    } else if (effectiveError) {
      statusLabel = 'Lỗi kết nối';
      statusTone = 'danger';
    } else {
      statusLabel = 'Chưa có bản ghi';
      statusTone = 'neutral';
    }
  } else if (effectiveError || isStale) {
    statusLabel = 'Dữ liệu cũ';
    statusTone = 'warning';
    isStale = true;
  } else if (
    isPrimaryZero &&
    (!assets.length ||
      assets.every(
        (a) =>
          a.displayValue === '0 ₫' ||
          a.displayValue === '$0' ||
          a.displayValue.startsWith('0 ') ||
          a.displayValue.startsWith('0,') ||
          a.displayValue.startsWith('0.'),
      ))
  ) {
    statusLabel = 'Hết số dư';
    statusTone = 'danger';
  } else if (threshold?.isBelowThreshold) {
    statusLabel = 'Sắp hết tiền';
    statusTone = 'warning';
  } else {
    statusLabel = 'Hoạt động';
    statusTone = 'success';
  }

  // USD Rate Info (if supplied)
  let usdRateInfo: SupplierWalletViewModel['usdRateInfo'] = null;
  if (data?.usdRate != null) {
    const rateFmt = formatDecimalAmount(data.usdRate);
    if (rateFmt !== null) {
      usdRateInfo = {
        rateFormatted: `1 USD = ${rateFmt} ₫`,
        label: 'Tỷ giá tham chiếu',
        sourceNote: 'Tỷ giá nội bộ đối tác CanBoSo ghi nhận cho ví hợp nhất',
      };
    }
  }

  const primaryAmountLabel = 'Số dư khả dụng';

  return {
    supplierId: 'canboso',
    supplierName: 'CanBoSo',
    supplierSubtitle: 'Buyer API 2.2.0',
    supplierTitle: 'CanBoSo',
    configured: true,
    hasData,
    statusLabel,
    statusTone,
    statusDescription: effectiveError ?? undefined,
    isStale,
    primaryAmountFormatted,
    primaryAmountLabel,
    primaryCurrency: data?.money?.currency,
    isPrimaryZero,
    fetchedAtFormatted: snapshot.fetched_at ? formatDateTimeVi(snapshot.fetched_at) : null,
    lastAttemptAtFormatted: snapshot.last_attempt_at ? formatDateTimeVi(snapshot.last_attempt_at) : null,
    supplierUpdatedAtFormatted: data?.updatedAt ? formatDateTimeVi(data.updatedAt) : null,
    threshold,
    assets,
    usdRateInfo,
    errorCode: snapshot.error_code,
    errorMessage: effectiveError,
    isAuthError,
    isRateLimited,
    refreshAvailableAt: snapshot.refresh_available_at ?? null,
    externalUrl: null, // No verified top-up portal for CanBoSo!
    externalUrlLabel: null,
    disclaimer,
  };
}

/**
 * Normalized ViewModel for Vuavia Wallet.
 * Formats confirmed VND balances; preserves raw units from older backends,
 * handles snapshot nullability and auth/rate-limit error codes accurately.
 */
export function toVuaviaWalletViewModel(
  snapshot: VuaviaReadSnapshot | null,
  errorNote?: string | null,
): SupplierWalletViewModel {
  let disclaimer =
    'Số dư ví Vuavia dùng đơn vị VND. Việc hiển thị số dư không bật mua hàng tự động.';

  if (!snapshot) {
    return {
      supplierId: 'vuavia',
      supplierName: 'Vuavia',
      supplierSubtitle: 'API v2',
      supplierTitle: 'Vuavia',
      configured: true,
      hasData: false,
      statusLabel: errorNote ? 'Lỗi kết nối' : 'Đang kiểm tra...',
      statusTone: errorNote ? 'danger' : 'neutral',
      statusDescription: errorNote ?? undefined,
      isStale: false,
      primaryAmountFormatted: null,
      primaryAmountLabel: 'Số dư khả dụng',
      isPrimaryZero: false,
      fetchedAtFormatted: null,
      lastAttemptAtFormatted: null,
      supplierUpdatedAtFormatted: null,
      threshold: null,
      assets: [],
      usdRateInfo: null,
      errorCode: null,
      errorMessage: errorNote ?? null,
      isAuthError: false,
      isRateLimited: false,
      refreshAvailableAt: null,
      externalUrl: null,
      externalUrlLabel: null,
      disclaimer,
    };
  }

  const isConfigured = snapshot.configured !== false && snapshot.error_code !== 'VUAVIA_NOT_CONFIGURED';
  if (!isConfigured) {
    return {
      supplierId: 'vuavia',
      supplierName: 'Vuavia',
      supplierSubtitle: 'API v2',
      supplierTitle: 'Vuavia',
      configured: false,
      hasData: false,
      statusLabel: 'Chưa cấu hình',
      statusTone: 'neutral',
      statusDescription: 'Chưa cấu hình API Key đối tác Vuavia trên máy chủ',
      isStale: false,
      primaryAmountFormatted: null,
      primaryAmountLabel: 'Số dư khả dụng',
      isPrimaryZero: false,
      fetchedAtFormatted: null,
      lastAttemptAtFormatted: snapshot.last_attempt_at ? formatDateTimeVi(snapshot.last_attempt_at) : null,
      supplierUpdatedAtFormatted: null,
      threshold: null,
      assets: [],
      usdRateInfo: null,
      errorCode: snapshot.error_code,
      errorMessage: 'Chưa cấu hình API Key đối tác Vuavia trên máy chủ (`VUAVIA_API_KEY`).',
      isAuthError: false,
      isRateLimited: false,
      refreshAvailableAt: null,
      externalUrl: null,
      externalUrlLabel: null,
      disclaimer,
    };
  }

  const rawData = snapshot.data as {
    money?: { amount: string; currency: string };
    balance?: number | string;
    updatedAt?: string | null;
  } | null;

  let amountStr: string | null = null;
  let rawCurrency = 'UNVERIFIED';
  if (rawData?.money?.amount != null) {
    amountStr = String(rawData.money.amount);
    rawCurrency = rawData.money.currency || 'UNVERIFIED';
  } else if (rawData?.balance != null) {
    amountStr = String(rawData.balance);
  }
  if (rawCurrency === 'UNVERIFIED') {
    disclaimer = 'Backend đang trả đơn vị chưa xác minh (UNVERIFIED). Cần cập nhật backend để hiển thị VND; không tự quy đổi số dư.';
  }

  const hasData = amountStr !== null;
  const isPrimaryZero = amountStr === '0' || amountStr === '0.0';

  const isAuthError =
    snapshot.error_code === 'VUAVIA_AUTH_FAILED' ||
    snapshot.error_code === 'VUAVIA_FORBIDDEN' ||
    snapshot.error_code === 'SUPPLIER_UNAUTHORIZED' ||
    snapshot.error_code === 'SUPPLIER_HTTP_403';
  const isRateLimited =
    snapshot.error_code === 'VUAVIA_RATE_LIMITED' ||
    snapshot.error_code === 'VUAVIA_REFRESH_COOLDOWN' ||
    snapshot.error_code === 'WALLET_REFRESH_RATE_LIMITED' ||
    snapshot.error_code === 'SUPPLIER_HTTP_429';

  let effectiveError: string | null = null;
  if (isAuthError) {
    effectiveError =
      'Lỗi xác thực API Key trên máy chủ (HTTP 401/403). Cần kiểm tra cấu hình VUAVIA_API_KEY.';
  } else if (isRateLimited) {
    effectiveError =
      'Vuavia đang giới hạn tần suất hoặc đang trong thời gian chờ cooldown.';
  } else if (snapshot.error_code === 'VUAVIA_SNAPSHOT_NOT_AVAILABLE') {
    effectiveError = 'Chưa có snapshot số dư. Nhấn kiểm tra để đồng bộ lần đầu.';
  } else if (snapshot.error_code) {
    effectiveError = friendlyError({ code: snapshot.error_code, statusCode: 502 });
  } else if (errorNote) {
    effectiveError = errorNote;
  }

  // Format only the currency explicitly supplied by the backend.
  let primaryAmountFormatted: string | null = null;
  if (hasData && amountStr !== null) {
    const formattedNum = rawCurrency === 'VND'
      ? formatCurrencyDecimal(amountStr, 'VND')
      : formatDecimalAmount(amountStr);
    primaryAmountFormatted = formattedNum ?? amountStr;
  }

  const assets: SupplierWalletAssetItem[] = [];
  if (hasData && rawCurrency === 'VND') {
    assets.push({ key: 'vnd-currency', label: 'Tiền tệ', displayValue: 'VND' });
  }
  if (hasData && rawCurrency === 'UNVERIFIED') {
    assets.push({
      key: 'unverified-currency',
      label: 'Tiền tệ',
      displayValue: 'Chưa xác minh (UNVERIFIED)',
      subLabel: 'Không quy đổi gộp vào tổng VND',
    });
  }

  let statusLabel: string;
  let statusTone: SupplierWalletStatusTone;
  let isStale = snapshot.is_stale;

  if (isAuthError) {
    statusLabel = 'Lỗi xác thực';
    statusTone = 'danger';
    isStale = true;
  } else if (isRateLimited) {
    statusLabel = 'Giới hạn tần suất';
    statusTone = 'warning';
    isStale = true;
  } else if (!hasData) {
    if (snapshot.error_code === 'VUAVIA_SNAPSHOT_NOT_AVAILABLE') {
      statusLabel = 'Chưa có bản ghi';
      statusTone = 'neutral';
    } else if (effectiveError) {
      statusLabel = 'Lỗi kết nối';
      statusTone = 'danger';
    } else {
      statusLabel = 'Chưa có bản ghi';
      statusTone = 'neutral';
    }
  } else if (effectiveError || isStale) {
    statusLabel = 'Dữ liệu cũ';
    statusTone = 'warning';
    isStale = true;
  } else if (isPrimaryZero) {
    statusLabel = 'Hết số dư';
    statusTone = 'danger';
  } else {
    statusLabel = 'Hoạt động';
    statusTone = 'success';
  }

  return {
    supplierId: 'vuavia',
    supplierName: 'Vuavia',
    supplierSubtitle: 'API v2',
    supplierTitle: 'Vuavia',
    configured: true,
    hasData,
    statusLabel,
    statusTone,
    statusDescription: effectiveError ?? undefined,
    isStale,
    primaryAmountFormatted,
    primaryAmountLabel: rawCurrency === 'VND' ? 'Số dư khả dụng (VND)' : 'Số dư khả dụng (đơn vị nguồn)',
    primaryCurrency: rawCurrency === 'UNVERIFIED' ? 'Đơn vị nguồn' : rawCurrency,
    isPrimaryZero,
    fetchedAtFormatted: snapshot.fetched_at ? formatDateTimeVi(snapshot.fetched_at) : null,
    lastAttemptAtFormatted: snapshot.last_attempt_at ? formatDateTimeVi(snapshot.last_attempt_at) : null,
    supplierUpdatedAtFormatted: rawData?.updatedAt ? formatDateTimeVi(rawData.updatedAt) : null,
    threshold: null,
    assets,
    usdRateInfo: null,
    errorCode: snapshot.error_code,
    errorMessage: effectiveError,
    isAuthError,
    isRateLimited,
    refreshAvailableAt: snapshot.last_attempt_at && Number.isFinite(Date.parse(snapshot.last_attempt_at))
      ? new Date(Date.parse(snapshot.last_attempt_at) + 60_000).toISOString()
      : null,
    externalUrl: null,
    externalUrlLabel: null,
    disclaimer,
  };
}
