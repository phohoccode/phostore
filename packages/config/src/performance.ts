import { AsyncLocalStorage } from 'node:async_hooks';
import { performance } from 'node:perf_hooks';

export type PerformancePhase = 'dbAcquire' | 'dbQuery' | 'supplierHttp' | 'payosHttp' | 'bffApi';
type PhaseTotals = {
  count: number;
  failed: number;
  totalMs: number;
  maxMs: number;
  rows: number;
  estimatedBytes: number;
};
export type PerformanceMeasurement = { rows?: number; estimatedBytes?: number };
export type PerformanceTrace = {
  readonly correlationId: string;
  readonly phases: Map<PerformancePhase, PhaseTotals>;
};
const context = new AsyncLocalStorage<PerformanceTrace | undefined>();
const phases: PerformancePhase[] = ['dbAcquire', 'dbQuery', 'supplierHttp', 'payosHttp', 'bffApi'];
const noop = () => {};

export function createPerformanceTrace(correlationId: string): PerformanceTrace {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(correlationId)) throw new Error('INVALID_TRACE_ID');
  return { correlationId, phases: new Map() };
}
export function currentPerformanceTrace(): PerformanceTrace | undefined {
  return context.getStore();
}
export function runWithPerformanceTrace<T>(trace: PerformanceTrace | undefined, call: () => T): T {
  return context.run(trace, call);
}
/** Bounded numeric aggregates only: never retain SQL, URLs, bodies, rows or errors. */
export function beginPerformancePhase(
  phase: PerformancePhase,
): (succeeded: boolean, measurement?: PerformanceMeasurement) => void {
  const trace = context.getStore();
  if (!trace) return noop;
  const startedAt = performance.now();
  const totals =
    trace.phases.get(phase) ??
    ({
      count: 0,
      failed: 0,
      totalMs: 0,
      maxMs: 0,
      rows: 0,
      estimatedBytes: 0,
    } satisfies PhaseTotals);
  trace.phases.set(phase, totals);
  totals.count++;
  let finished = false;
  return (succeeded, measurement) => {
    if (finished) return;
    finished = true;
    const durationMs = performance.now() - startedAt;
    totals.totalMs += durationMs;
    totals.maxMs = Math.max(totals.maxMs, durationMs);
    totals.rows += Math.max(0, Math.floor(measurement?.rows ?? 0));
    totals.estimatedBytes += Math.max(0, Math.floor(measurement?.estimatedBytes ?? 0));
    if (!succeeded) totals.failed++;
  };
}
export async function measurePerformancePhase<T>(
  phase: PerformancePhase,
  call: () => Promise<T>,
): Promise<T> {
  const finish = beginPerformancePhase(phase);
  try {
    const result = await call();
    finish(true);
    return result;
  } catch (error) {
    finish(false);
    throw error;
  }
}
export function performanceSummary(trace: PerformanceTrace): Record<string, number> {
  const output: Record<string, number> = {};
  for (const phase of phases) {
    const totals = trace.phases.get(phase);
    if (!totals) continue;
    output[`${phase}Count`] = totals.count;
    output[`${phase}Failed`] = totals.failed;
    output[`${phase}TotalMs`] = Math.round(totals.totalMs * 100) / 100;
    output[`${phase}MaxMs`] = Math.round(totals.maxMs * 100) / 100;
    if (totals.rows) output[`${phase}Rows`] = totals.rows;
    if (totals.estimatedBytes) output[`${phase}EstimatedBytes`] = totals.estimatedBytes;
  }
  return output;
}
