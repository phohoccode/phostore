export const SALES_CHANNELS = ['TELEGRAM_QR', 'TELEGRAM_STARS', 'WEBSITE', 'UNKNOWN'] as const;
export type SalesChannel = (typeof SALES_CHANNELS)[number];
export const DELIVERY_CHANNELS = ['WEBSITE', 'TELEGRAM', 'UNKNOWN'] as const;
export type DeliveryChannel = (typeof DELIVERY_CHANNELS)[number];

export function normalizeSalesChannel(value: unknown): SalesChannel {
  return SALES_CHANNELS.includes(value as SalesChannel) ? (value as SalesChannel) : 'UNKNOWN';
}
export function normalizeDeliveryChannel(value: unknown): DeliveryChannel {
  return DELIVERY_CHANNELS.includes(value as DeliveryChannel)
    ? (value as DeliveryChannel)
    : 'UNKNOWN';
}
/** Routing policy, NOT evidence that any delivery has happened. */
export function plannedDeliveryChannel(salesChannel: unknown): DeliveryChannel {
  if (salesChannel === 'WEBSITE') return 'WEBSITE';
  if (salesChannel === 'TELEGRAM_QR') return 'TELEGRAM';
  return 'UNKNOWN';
}
export type DeliveryChannelFields = {
  /** Additive fields; old consumers may omit them. Current APIs always populate them. */
  salesChannel?: SalesChannel;
  deliveryChannel?: DeliveryChannel;
  readyToDownload?: boolean;
  deliveryEvidence?: 'VERIFIED' | 'UNVERIFIED' | 'NOT_DELIVERED';
};
export type DeliveryEventFields = {
  /** Actual attempt channel, never inferred from sales channel/customer identity. */
  deliveryChannel?: DeliveryChannel;
  attemptNo?: number | null;
  partNo?: number | null;
  source?: 'PAYMENT_EVENT' | 'PURCHASE_EVENT' | 'DELIVERY_ATTEMPT' | 'AUDIT_LOG';
};
