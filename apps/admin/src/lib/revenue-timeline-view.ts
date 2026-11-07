import type { OverviewTimeline } from '@sumistore/contracts';
import type { ChartDataPoint } from '@/types/dashboard-view';

export function revenueTimelineView(dto: OverviewTimeline): ChartDataPoint[] {
  if (!dto.range || !['hour', 'day'].includes(dto.range.granularity) ||
    !Array.isArray(dto.timeline) || dto.timeline.length === 0 || dto.timeline.length > 30) {
    throw new Error('INVALID_REVENUE_TIMELINE');
  }
  let previous = -Infinity;
  return dto.timeline.map(point => {
    const timestamp = Date.parse(point.timestamp);
    if (!Number.isFinite(timestamp) || timestamp <= previous ||
      !Number.isSafeInteger(point.revenueVnd) || point.revenueVnd < 0 ||
      !Number.isSafeInteger(point.orderCount) || point.orderCount < 0 ||
      ![point.costVnd, point.profitVnd].every(value => value === null || Number.isSafeInteger(value)) ||
      (point.costVnd === null) !== (point.profitVnd === null)) {
      throw new Error('INVALID_REVENUE_TIMELINE');
    }
    previous = timestamp;
    return { time: point.time, revenue: point.revenueVnd, profit: point.profitVnd, orders: point.orderCount };
  });
}
