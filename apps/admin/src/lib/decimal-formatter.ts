/**
 * Zero-dependency, arbitrary-precision decimal string formatter.
 *
 * Prevents IEEE-754 precision loss and avoids float rounding.
 * Designed specifically for high-precision supplier balances such as CanBoSo.
 */

export interface DecimalFormatOptions {
  thousandSeparator?: string;
  decimalSeparator?: string;
}

/**
 * Format an arbitrary decimal string with thousand separators for the integer part,
 * preserving all fractional digits verbatim without rounding.
 *
 * Example:
 * '9007199254740993.123456789123456789' -> '9.007.199.254.740.993,123456789123456789'
 * '0' -> '0'
 * '0.000000000000000001' -> '0,000000000000000001'
 */
export function formatDecimalAmount(
  amount: string | null | undefined,
  options?: DecimalFormatOptions,
): string | null {
  if (amount == null) return null;
  const trimmed = String(amount).trim();
  if (!trimmed || !/^-?\d+(?:\.\d+)?$/.test(trimmed)) return null;

  const thousandSep = options?.thousandSeparator ?? '.';
  const decimalSep = options?.decimalSeparator ?? ',';

  const isNegative = trimmed.startsWith('-');
  const raw = isNegative ? trimmed.slice(1) : trimmed;
  const [intPart, fracPart] = raw.split('.');

  // Insert thousand separators from the right
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, thousandSep);
  const formatted =
    fracPart !== undefined ? `${formattedInt}${decimalSep}${fracPart}` : formattedInt;

  return isNegative ? `-${formatted}` : formatted;
}

/**
 * Format a decimal string with currency notation while preserving full precision.
 * Respects bounded arbitrary currencies without assuming fixed enums.
 */
export function formatCurrencyDecimal(
  amount: string | null | undefined,
  currency?: string | null,
  options?: DecimalFormatOptions,
): string | null {
  const formatted = formatDecimalAmount(amount, options);
  if (formatted === null) return null;

  const curr = (currency || '').trim();
  if (!curr) return formatted;

  const upper = curr.toUpperCase();
  if (upper === 'VND' || upper === 'VNĐ') {
    return `${formatted} ₫`;
  }

  // Any other bounded currency: suffix with space (e.g. USD, USDT, EUR, CREDIT)
  return `${formatted} ${curr}`;
}
