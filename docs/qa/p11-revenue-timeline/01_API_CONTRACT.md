# API contract

`GET /admin/overview/revenue-timeline?range=today|last7days|last30days`

The endpoint is protected by the existing admin/member authentication hook and returns the existing `{ data, requestId }` envelope. `range` is whitelisted; invalid or extra query fields return 400.

```ts
interface OverviewTimeline {
  range: { from: string; to: string; granularity: 'hour'|'day'; timeZone: 'Asia/Ho_Chi_Minh' };
  timeline: Array<{ time: string; timestamp: string; revenueVnd: number; costVnd: number|null; profitVnd: number|null; orderCount: number }>;
}
```

`today` starts at 00:00 ICT and ends at the current instant, with hourly buckets. The day ranges include every local calendar day in the bounded range, including zero buckets. Timestamps are ISO UTC instants representing ICT bucket boundaries. The example below is illustrative only and is not runtime mock data:

```json
{"time":"08:00","timestamp":"2026-11-07T01:00:00.000Z","revenueVnd":120000,"costVnd":80000,"profitVnd":40000,"orderCount":2}
```

Zero means a bucket has no paid orders. Null cost/profit means at least one paid order in that bucket has no valid cost snapshot.
