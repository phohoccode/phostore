import type { OverviewTimeline } from '@sumistore/contracts';
import type { ChartDataPoint } from '@/types/dashboard-view';

export interface RevenueTimelineSummary {
  revenue: number;
  cost: number | null;
  profit: number | null;
}

export function revenueTimelineView(dto: OverviewTimeline): ChartDataPoint[] {
  if (
    !dto.range ||
    !['hour', 'day'].includes(dto.range.granularity) ||
    !Array.isArray(dto.timeline) ||
    dto.timeline.length === 0 ||
    dto.timeline.length > 30
  ) {
    throw new Error('INVALID_REVENUE_TIMELINE');
  }
  let previous = -Infinity;
  return dto.timeline.map((point) => {
    const timestamp = Date.parse(point.timestamp);
    if (
      !Number.isFinite(timestamp) ||
      timestamp <= previous ||
      !Number.isSafeInteger(point.revenueVnd) ||
      point.revenueVnd < 0 ||
      !Number.isSafeInteger(point.orderCount) ||
      point.orderCount < 0 ||
      ![point.costVnd, point.profitVnd].every(
        (value) => value === null || Number.isSafeInteger(value),
      ) ||
      (point.costVnd === null) !== (point.profitVnd === null)
    ) {
      throw new Error('INVALID_REVENUE_TIMELINE');
    }
    previous = timestamp;
    return {
      time: point.time,
      revenue: point.revenueVnd,
      cost: point.costVnd,
      profit: point.profitVnd,
      orders: point.orderCount,
    };
  });
}

/**
 * Summarize the already aggregated timeline so the KPI strip follows its
 * selected range and channel without loading or scanning order rows.
 */
export function summarizeRevenueTimeline(data: ChartDataPoint[]): RevenueTimelineSummary {
  let revenue = 0;
  let cost = 0;
  let hasUnknownCost = false;

  for (const point of data) {
    revenue += point.revenue;
    if (point.cost === null || point.profit === null) {
      hasUnknownCost = true;
    } else {
      cost += point.cost;
    }
  }

  return {
    revenue,
    cost: hasUnknownCost ? null : cost,
    profit: hasUnknownCost ? null : revenue - cost,
  };
}
