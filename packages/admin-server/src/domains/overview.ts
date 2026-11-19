import type { AdminOverviewDto, AdminOverviewQuery } from '@sumistore/contracts';
import type { AdminServerTransport } from '../transport.js';
import { queryString } from './helpers.js';

export interface OverviewAdminApi {
  getOverview(input?: AdminOverviewQuery): Promise<AdminOverviewDto>;
  getRevenueTimeline(
    range?: string,
    channel?: 'TELEGRAM_QR' | 'TELEGRAM_STARS' | 'WEBSITE' | 'UNKNOWN',
  ): Promise<import('@sumistore/contracts').OverviewTimeline>;
}

export function createOverviewAdminApi(transport: AdminServerTransport): OverviewAdminApi {
  const provider: OverviewAdminApi = {
    async getOverview(input = {}) {
      return transport.get(`/admin/overview${queryString(input)}`);
    },
    async getRevenueTimeline(range = 'today', channel) {
      return transport.get(
        `/admin/overview/revenue-timeline${queryString({ range, ...(channel ? { channel } : {}) })}`,
      );
    },
  };
  return provider;
}
