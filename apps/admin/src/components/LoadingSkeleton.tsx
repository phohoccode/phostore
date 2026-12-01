'use client';

/**
 * Barrel re-exports preserving all admin/table/drawer skeleton components after domain split.
 */
export {
  KpiCardSkeleton,
  LoadingSkeletonCard,
  LoadingSkeletonTable,
  PageHeaderSkeleton,
  RevenueChartBodySkeleton,
  RevenueTimelineSkeleton,
  TablePaginationSkeleton,
} from './skeletons/skeleton-primitives';

export {
  DashboardLoadingSkeleton,
  OrderResolutionsTableSkeleton,
  OrdersLoadingSkeleton,
  OrdersTableSkeleton,
} from './skeletons/skeleton-orders';

export {
  CustomersLoadingSkeleton,
  CustomersSearchBarSkeleton,
  CustomersTableSkeleton,
  DiscountsLoadingSkeleton,
  DiscountsTableSkeleton,
  ProductsLoadingSkeleton,
  ProductsTableSkeleton,
} from './skeletons/skeleton-catalog-tables';

export {
  AnnouncementsAdminLoadingSkeleton,
  AnnouncementsAdminTableSkeleton,
  CustomerWalletsLoadingSkeleton,
  FulfillmentLoadingSkeleton,
  FulfillmentTableSkeleton,
  PaymentsLoadingSkeleton,
  PaymentsTableSkeleton,
  SettingsLoadingSkeleton,
  SettingsTabsSkeleton,
  WalletLoadingSkeleton,
} from './skeletons/skeleton-operations-pages';

export {
  DrawerCardSkeleton,
  DrawerDetailLoadingSkeleton,
  DrawerHeaderSkeleton,
  DrawerTimelineSkeleton,
  type DrawerSkeletonType,
} from './skeletons/skeleton-drawers';
