'use client';

/**
 * Barrel re-exports preserving all status/channel/supplier badge exports after domain split.
 */
export {
  ActionBadge,
  CategoryBadge,
  FilterChip,
  StatusBadge,
  inferBadgeToneFromClasses,
  type BadgeTone,
} from './Badge';

export {
  DeliveryStatusBadge,
  OrderStatusBadge,
  PaidUndeliveredBadge,
  PurchaseStatusBadge,
  getContextualDeliveryMeta,
  type DeliveryStatusBadgeProps,
  type PaidUndeliveredBadgeProps,
} from './status-badges/order-status-badges';

export {
  ComplianceBadge,
  OverdueBadge,
  PaymentStatusBadge,
  RefundStatusBadge,
  ResolutionStatusBadge,
  type RefundStatusBadgeProps,
  type ResolutionStatusBadgeProps,
} from './status-badges/resolution-status-badges';

export {
  BotHealthBadge,
  CHANNEL_META,
  ChannelBadge,
  DeliveryTypeBadge,
  ProductStatusBadge,
  ProductTypeBadge,
  SupplierBadge,
  SupplierStockBadge,
  type AdminChannel,
  type ChannelBadgeProps,
  type DeliveryTypeBadgeProps,
  type ProductTypeBadgeProps,
  type SupplierBadgeProps,
  type SupplierStockBadgeProps,
} from './status-badges/catalog-channel-badges';
