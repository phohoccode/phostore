export interface StatusMeta {
  label: string;
  badgeClass: string;
  description: string;
  isAttention?: boolean;
}

/**
 * Format currency VND strictly according to project conventions.
 */
export function formatCurrencyVnd(amount: number | null | undefined, fallback = '0 ₫'): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return fallback;
  }
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Canonical integer VND formatter used across storefront, checkout, wallet, and admin UI.
 */
export function formatVnd(amount: number): string {
  return formatCurrencyVnd(amount);
}

/**
 * Format sale price strictly adhering to null-aware semantic:
 * null => 'Chưa đặt giá' (never 0 ₫)
 */
export function formatSalePriceVnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) {
    return 'Chưa đặt giá';
  }
  return formatCurrencyVnd(amount);
}

/**
 * Format supplier balance adhering to null-aware semantic:
 * null => 'Chưa xác minh' (never 0 ₫)
 */
export function formatSupplierBalanceVnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) {
    return 'Chưa xác minh';
  }
  return formatCurrencyVnd(amount);
}

/**
 * Format thousand separated integer string (e.g. 290000 -> 290.000)
 */
export function formatThousandSeparated(val: number | null | undefined): string {
  if (val === null || val === undefined || isNaN(val)) return '0';
  return new Intl.NumberFormat('vi-VN').format(val);
}

/**
 * Parse thousand separated or plain string back to integer number
 */
export function parseNumberString(str: string): number {
  const cleaned = str.replace(/\D/g, '');
  if (!cleaned) return 0;
  return parseInt(cleaned, 10);
}

/**
 * Format date & time with vi-VN locale in Asia/Ho_Chi_Minh timezone.
 */
export function formatDateTimeVi(isoString: string | null | undefined): string {
  if (!isoString) return 'Chưa có thông tin';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isoString;
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return isoString;
  }
}

/**
 * Format short time (e.g. 14:35 02/11)
 */
export function formatShortDateTimeVi(isoString: string | null | undefined): string {
  if (!isoString) return '—';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isoString;
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return isoString;
  }
}

/**
 * Format relative time in Vietnamese (e.g. "Vừa xong", "15 phút trước", "2 giờ trước")
 */
export function formatRelativeTimeVi(isoString: string | null | undefined): string {
  if (!isoString) return 'Chưa đồng bộ';
  try {
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return '—';
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffSec < 60) return 'Vừa xong';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} phút trước`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours} giờ trước`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `${diffDays} ngày trước`;

    return formatShortDateTimeVi(isoString);
  } catch {
    return '—';
  }
}
