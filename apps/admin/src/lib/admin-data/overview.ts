import type { AdminOverviewQuery } from '@sumistore/contracts';
import type { AdminOverviewDto } from '@sumistore/contracts';
import type { AdminOverview } from '@/types/dashboard-view';
import { isValidAdminBadgesDto } from '../admin-badges';
import type { AdminBadgesDto } from '../admin-badges';
import { AdminApiError } from '../admin-errors';
import type { AdminQueryClient } from '../admin-query-client';
import type { RequestOptions } from './request-options';

export interface OverviewDataProvider {
  getRevenueTimeline(
    range: import('@sumistore/contracts').OverviewTimelineRange,
    queryOrOptions?:
      { channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN' } | RequestOptions,
    options?: RequestOptions,
  ): Promise<import('@sumistore/contracts').OverviewTimeline>;
  getBadges(options?: RequestOptions): Promise<AdminBadgesDto>;
  getOverview(query?: AdminOverviewQuery, options?: RequestOptions): Promise<AdminOverview>;
}

export function createOverviewDataProvider(client: AdminQueryClient): OverviewDataProvider {
  const provider: OverviewDataProvider = {
    async getBadges(options) {
      const dto = await client.request<unknown>('badges', { signal: options?.signal });
      if (!isValidAdminBadgesDto(dto)) {
        throw new AdminApiError(
          'Không thể đọc số liệu thông báo điều hướng.',
          502,
          'ADMIN_INVALID_RESPONSE',
        );
      }
      return dto;
    },
    async getRevenueTimeline(range, queryOrOptions, maybeOptions) {
      const query = queryOrOptions && 'channel' in queryOrOptions ? queryOrOptions : undefined;
      const options: RequestOptions | undefined = query
        ? maybeOptions
        : (queryOrOptions as RequestOptions | undefined);
      const sp = new URLSearchParams({ range });
      if (query?.channel) sp.set('channel', query.channel);
      return client.request(`overview/revenue-timeline?${sp.toString()}`, {
        signal: options?.signal,
      });
    },
    async getOverview(query, options) {
      const sp = new URLSearchParams();
      if (query?.from) sp.set('from', query.from);
      if (query?.to) sp.set('to', query.to);
      const q = sp.toString() ? `?${sp.toString()}` : '';

      const dto = await client.request<AdminOverviewDto>(`overview${q}`, {
        signal: options?.signal,
      });
      const counts = [
        dto.orders?.total,
        dto.orders?.paid,
        dto.orders?.delivered,
        dto.orders?.attention,
        dto.paidAmountVnd?.live,
      ];
      if (
        counts.some((value) => !Number.isSafeInteger(value) || value < 0) ||
        ![dto.estimatedSupplierCostVnd, dto.estimatedGrossProfitVnd].every(
          (value) => value === null || Number.isSafeInteger(value),
        ) ||
        !dto.supplierBalance ||
        !['UNKNOWN', 'ONLINE', 'OFFLINE', 'DEGRADED'].includes(dto.workerState) ||
        !dto.dataUpdatedAt ||
        !Number.isFinite(Date.parse(dto.dataUpdatedAt))
      ) {
        throw new AdminApiError(
          'Không thể đọc số liệu tổng quan. Vui lòng thử lại.',
          502,
          'ADMIN_INVALID_RESPONSE',
        );
      }

      // Live revenue only per contract (test amounts are never added to live revenue)
      const liveRev = dto.paidAmountVnd.live;
      return {
        ordersToday: dto.orders.total,
        paidOrdersToday: dto.orders.paid,
        deliveredOrdersToday: dto.orders.delivered,
        attentionOrders: dto.orders.attention,
        revenueVnd: liveRev,
        supplierCostVnd: dto.estimatedSupplierCostVnd,
        grossProfitVnd: dto.estimatedGrossProfitVnd,
        supplierBalanceVnd: dto.supplierBalance.supplierBalanceVnd,
        supplierBalanceCheckedAt: dto.supplierBalance.supplierBalanceCheckedAt,
        isLowBalance: dto.supplierBalance.isLowBalance,
        botHealth: dto.workerState,
        dataUpdatedAt: dto.dataUpdatedAt,
      };
    },
  };
  return provider;
}
