import { verifiedDeliverySql } from '@sumistore/fulfillment';
import { PAYMENT_STATUSES } from '@sumistore/contracts';
import { paymentIntentStatusSql } from '@sumistore/payments';

type Page = { page: number; limit: number };

export type AdminOrderQuery = Page & {
  status?: string | undefined;
  search?: string | undefined;
  publicCode?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN' | undefined;
  dateField?: 'createdAt' | 'paidAt' | undefined;
  customerRef?: string | undefined;
  sort?: 'createdAt' | 'amountVnd' | undefined;
  direction?: 'asc' | 'desc' | undefined;
};

export type AdminCustomerQuery = Page & {
  /** Internal exact lookup; never accepted from customer list HTTP query parameters. */
  customerRef?: string | undefined;
  search?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN' | undefined;
};

export type AdminCustomerRole = 'admin' | 'owner';
export type AdminOverviewQuery = { from: string; to: string };
export type AdminReadRow = Record<string, unknown>;

// The intent is authoritative when present; historical orders retain their legacy mapping.
export const paymentStatusSql = `CASE WHEN i.status IN (${PAYMENT_STATUSES.map((status) => `'${status}'`).join(',')}) THEN ${paymentIntentStatusSql}
  WHEN o.payment_state='PENDING_PAYMENT' THEN 'PENDING'
  WHEN o.payment_state='PAID' THEN 'PAID'
  WHEN o.payment_state='PAYMENT_EXPIRED' THEN 'EXPIRED'
  WHEN o.payment_state='PAYMENT_CANCELED' THEN 'CANCELED'
  WHEN o.payment_state='PAYMENT_CANCELING' THEN 'CANCEL_PENDING'
  WHEN o.payment_state IN ('PAYMENT_MISMATCH','PAYMENT_RECONCILING') THEN 'PAYMENT_REVIEW'
  ELSE 'UNKNOWN' END`;

export const deliveryVerifiedSql = verifiedDeliverySql();
export const orderAttentionSql = `((${paymentStatusSql})='PAYMENT_REVIEW' OR o.purchase_state IN ('RECONCILING','PURCHASE_FAILED') OR o.fulfillment_state IN ('DELIVERY_FAILED','DELIVERY_UNCERTAIN') OR (o.fulfillment_state='DELIVERED' AND NOT ${deliveryVerifiedSql}) OR o.refund_state='REFUND_PENDING')`;
export const orderStateSql = `CASE
  WHEN o.refund_state IN ('REFUNDED','REFUND_PENDING') THEN o.refund_state
  WHEN o.fulfillment_state='DELIVERED' THEN CASE WHEN ${deliveryVerifiedSql} THEN 'DELIVERED' ELSE 'UNKNOWN' END
  WHEN o.fulfillment_state IN ('DELIVERING','DELIVERY_FAILED','DELIVERY_UNCERTAIN') THEN o.fulfillment_state
  WHEN o.purchase_state IN ('QUEUED','PURCHASING','RECONCILING','PURCHASE_FAILED','PURCHASED') THEN o.purchase_state
  WHEN (${paymentStatusSql})='PENDING' THEN 'PENDING_PAYMENT'
  ELSE (${paymentStatusSql}) END`;

export const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function integer(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isSafeInteger(n) ? n : null;
}

export function requiredInteger(value: unknown): number {
  const n = integer(value);
  if (n === null) throw new Error('ADMIN_UNSAFE_INTEGER');
  return n;
}

export function iso(value: unknown): string {
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) throw new Error('ADMIN_INVALID_TIMESTAMP');
  return date.toISOString();
}

export function nullableVnd(value: unknown): number | null {
  return value === null || value === undefined ? null : integer(value);
}

export function addParam(values: unknown[], value: unknown): string {
  values.push(value);
  return `$${values.length}`;
}

export function maskTelegramId(value: string | null): string | null {
  if (!value) return null;
  if (value.length <= 4) return '*'.repeat(value.length);
  return `${value.slice(0, 2)}${'*'.repeat(Math.max(2, value.length - 4))}${value.slice(-2)}`;
}

/** Resolves owner-scoped vs masked customer display label and Telegram ID formatting. */
export function resolveAdminCustomerIdentity(
  row: AdminReadRow,
  customerId: string,
  role: AdminCustomerRole,
): { displayName: string; username: string | null; telegramIdMasked: string | null } {
  const idShort = customerId.slice(0, 8);
  if (role !== 'owner') {
    return {
      displayName: `Khách hàng #${idShort}`,
      username: null,
      telegramIdMasked: null,
    };
  }
  const first = row.telegram_first_name == null ? '' : String(row.telegram_first_name).trim();
  const last = row.telegram_last_name == null ? '' : String(row.telegram_last_name).trim();
  const rawUsername = row.telegram_username ? String(row.telegram_username) : null;
  const displayName =
    first || last
      ? [first, last].filter(Boolean).join(' ')
      : rawUsername
        ? `@${rawUsername}`
        : `Khách hàng #${idShort}`;
  return {
    displayName,
    username: rawUsername ? `@${rawUsername}` : null,
    telegramIdMasked: maskTelegramId(row.telegram_user_id ? String(row.telegram_user_id) : null),
  };
}
