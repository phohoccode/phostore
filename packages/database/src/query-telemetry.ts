import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';

export type DatabaseService = 'api' | 'worker' | 'bot' | 'admin' | 'unspecified';
export type ReturnedDataMeasurement = { rows: number; estimatedBytes: number };

/** Bounded sampling of decoded values, not PostgreSQL wire/TLS or Supabase billing bytes. */
export function measureReturnedData(result: unknown): ReturnedDataMeasurement {
  let budget = 512;
  const size = (value: unknown, depth = 0): number => {
    if (--budget < 0 || depth > 8) return 0;
    if (value == null) return 4;
    if (Buffer.isBuffer(value)) return value.length * 2 + 2;
    if (value instanceof Date) return 26;
    if (typeof value === 'string') {
      const count = Math.min(value.length, 4096);
      return (
        2 + Math.ceil(Buffer.byteLength(value.slice(0, count)) * (value.length / (count || 1)))
      );
    }
    if (typeof value === 'number' || typeof value === 'bigint') return String(value).length;
    if (typeof value === 'boolean') return value ? 4 : 5;
    if (Array.isArray(value)) {
      const count = Math.min(value.length, 8);
      let bytes = 0;
      for (let index = 0; index < count; index++)
        bytes += size(value[Math.floor((index * value.length) / count)], depth + 1) + 1;
      return 2 + (count ? Math.ceil((bytes * value.length) / count) : 0);
    }
    if (typeof value === 'object') {
      const entries = Object.entries(value);
      let bytes = 0;
      const count = Math.min(entries.length, 64);
      for (const [key, item] of entries.slice(0, count))
        bytes += Buffer.byteLength(key) + 4 + size(item, depth + 1);
      return 2 + (count ? Math.ceil((bytes * entries.length) / count) : 0);
    }
    return 0;
  };
  const results = Array.isArray(result) ? result : [result];
  let rows = 0;
  let estimatedBytes = 0;
  for (const entry of results) {
    if (!entry || !Array.isArray(entry.rows)) continue;
    rows += entry.rows.length;
    estimatedBytes += size(entry.rows);
  }
  return { rows, estimatedBytes: Math.min(Number.MAX_SAFE_INTEGER, estimatedBytes) };
}

type Totals = {
  executions: number;
  errors: number;
  returnedRows: number;
  estimatedReturnedBytes: number;
  elapsedMs: number;
  maxMs: number;
};
export type DatabaseTelemetrySummary = {
  service: DatabaseService;
  event: 'database.summary';
  windowMs: number;
  estimate: 'bounded-decoded-value-sample';
  operations: Array<Totals & { fingerprint: string }>;
  acquisition: {
    count: number;
    errors: number;
    elapsedMs: number;
    maxMs: number;
    maxWaiting: number;
  };
};

/** One bounded aggregate per pool/minute, including work outside HTTP/job traces. */
export function createQueryTelemetry(options: {
  service: DatabaseService;
  emit: (summary: DatabaseTelemetrySummary) => void;
}) {
  const operations = new Map<string, Totals>();
  let stopped = false;
  let started = performance.now();
  let acquisition = { count: 0, errors: 0, elapsedMs: 0, maxMs: 0, maxWaiting: 0 };
  const emit = () => {
    if (!operations.size && !acquisition.count) return;
    try {
      options.emit({
        service: options.service,
        event: 'database.summary',
        windowMs: Math.round(performance.now() - started),
        estimate: 'bounded-decoded-value-sample',
        operations: [...operations].map(([fingerprint, totals]) => ({ fingerprint, ...totals })),
        acquisition: { ...acquisition },
      });
    } catch {
      // Observability must never fail a database operation or shutdown.
    }
    operations.clear();
    acquisition = { count: 0, errors: 0, elapsedMs: 0, maxMs: 0, maxWaiting: 0 };
    started = performance.now();
  };
  const timer = setInterval(emit, 60_000);
  timer.unref();
  return {
    begin(query: unknown) {
      const text =
        typeof query === 'string'
          ? query
          : query && typeof query === 'object' && 'text' in query && typeof query.text === 'string'
            ? query.text
            : '';
      let fingerprint = createHash('sha256').update(text).digest('hex').slice(0, 16);
      if (!operations.has(fingerprint) && operations.size >= 64) fingerprint = 'overflow';
      const at = performance.now();
      let completed = false;
      return (ok: boolean, result: ReturnedDataMeasurement) => {
        if (completed || stopped) return;
        completed = true;
        if (!operations.has(fingerprint) && operations.size >= 64) fingerprint = 'overflow';
        const totals = operations.get(fingerprint) ?? {
          executions: 0,
          errors: 0,
          returnedRows: 0,
          estimatedReturnedBytes: 0,
          elapsedMs: 0,
          maxMs: 0,
        };
        totals.executions++;
        if (!ok) totals.errors++;
        totals.returnedRows += result.rows;
        totals.estimatedReturnedBytes += result.estimatedBytes;
        const elapsed = performance.now() - at;
        totals.elapsedMs += elapsed;
        totals.maxMs = Math.max(totals.maxMs, elapsed);
        operations.set(fingerprint, totals);
      };
    },
    acquire(elapsedMs: number, ok: boolean, waiting: number) {
      if (stopped) return;
      acquisition.count++;
      if (!ok) acquisition.errors++;
      acquisition.elapsedMs += elapsedMs;
      acquisition.maxMs = Math.max(acquisition.maxMs, elapsedMs);
      acquisition.maxWaiting = Math.max(acquisition.maxWaiting, waiting);
    },
    flush: emit,
    stop() {
      clearInterval(timer);
      emit();
      stopped = true;
    },
  };
}
