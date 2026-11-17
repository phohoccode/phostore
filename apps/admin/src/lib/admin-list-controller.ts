'use client';

import { useListQuery, useListUrlSync } from './use-list-query';

export type AdminListRouteState<F> = {
  search: string;
  page: number;
  filters: F;
};

export type AdminListControllerOptions<F> = {
  initial: AdminListRouteState<F>;
  currentQuery: string;
  pathname: string;
  replace: (url: string, options: { scroll: boolean }) => void;
  serialize: (state: {
    search: string;
    debouncedSearch: string;
    page: number;
    filters: F;
  }) => string;
};

/** Composes list state with URL synchronization while preserving navigation restores. */
export function useAdminListController<F extends object>(options: AdminListControllerOptions<F>) {
  const list = useListQuery(options.initial.search, options.initial.page, options.initial.filters);
  const nextQuery = options.serialize(list);
  useListUrlSync({
    pathname: options.pathname,
    currentQuery: options.currentQuery,
    nextQuery,
    restore: () =>
      list.restore(options.initial.search, options.initial.page, options.initial.filters),
    replace: options.replace,
  });
  return list;
}

export function parsePositiveInt(raw: string | null, fallback = 1): number {
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 ? value : fallback;
}

export const ADMIN_CHANNELS = [
  'ALL',
  'TELEGRAM_QR',
  'TELEGRAM_STARS',
  'WEBSITE',
  'UNKNOWN',
] as const;

export function validAdminChannel<T extends string>(
  raw: string | null,
  allowed: readonly T[],
  fallback: T,
): T {
  return raw && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

export function serializeOperationsListUrl(input: {
  activeTab: 'all' | 'reconciliation';
  statusFilter: string;
  channelFilter: string;
  search: string;
  page: number;
  order: string;
  includeOrderId?: string;
}): string {
  const query = new URLSearchParams();
  if (input.activeTab === 'reconciliation') query.set('tab', 'reconciliation');
  if (input.activeTab === 'all' && input.statusFilter !== 'ALL')
    query.set('status', input.statusFilter);
  if (input.channelFilter !== 'ALL') query.set('channel', input.channelFilter);
  if (input.search.trim()) query.set('search', input.search.trim());
  if (input.page > 1) query.set('page', String(input.page));
  if (input.order && input.search.trim() === input.order) query.set('order', input.order);
  if (input.includeOrderId) query.set('orderId', input.includeOrderId);
  return query.toString();
}

export function serializeOrdersListUrl(input: {
  activeTab: 'orders' | 'resolutions';
  search: string;
  selectedStatus: string;
  selectedChannel: string;
  dateField: 'createdAt' | 'paidAt';
  sortField: 'createdAt' | 'amountVnd';
  sortAsc: boolean;
  page: number;
  selectedResolutionStatus: string;
  isOverdueOnly: boolean;
  resolutionPage: number;
  order: string;
  orderId: string;
}): string {
  const query = new URLSearchParams();
  if (input.activeTab === 'resolutions') query.set('tab', 'resolutions');
  if (input.search.trim()) query.set('search', input.search.trim());
  if (input.selectedStatus !== 'ALL') query.set('status', input.selectedStatus);
  if (input.selectedChannel !== 'ALL') query.set('channel', input.selectedChannel);
  if (input.dateField !== 'createdAt') query.set('dateField', input.dateField);
  if (input.sortField !== 'createdAt') query.set('sort', input.sortField);
  if (input.sortAsc) query.set('dir', 'asc');
  if (input.page > 1) query.set('page', String(input.page));
  if (input.selectedResolutionStatus !== 'ALL')
    query.set('resolutionStatus', input.selectedResolutionStatus);
  if (input.isOverdueOnly) query.set('overdue', 'true');
  if (input.resolutionPage > 1) query.set('resolutionPage', String(input.resolutionPage));
  if (input.order) query.set('order', input.order);
  if (input.orderId) query.set('orderId', input.orderId);
  return query.toString();
}
