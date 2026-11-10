import { AdminApiError } from './admin-errors';

/** Tracks a durable run; reaching this budget says nothing about its DB outcome. */
export async function pollCatalogSyncRun<T extends { status: string }>(options: {
  read: (signal: AbortSignal) => Promise<T>;
  onProgress: (run: T) => void;
  signal: AbortSignal;
  timeoutMs?: number;
  intervalMs?: number;
  requestTimeoutMs?: number;
}): Promise<T> {
  const startedAt = Date.now();
  // Includes queue wait and cleanup, unlike the former 40-poll (~60s) limit.
  const deadline = startedAt + (options.timeoutMs ?? 300_000);
  let failures = 0;
  let waitMs = 0;
  while (true) {
    options.signal.throwIfAborted();
    let remaining = deadline - Date.now();
    if (remaining <= 0) throw new AdminApiError('', 0, 'SYNC_TRACKING_STOPPED');
    if (waitMs) {
      await pause(Math.min(waitMs, remaining), options.signal);
      remaining = deadline - Date.now();
      if (remaining <= 0) throw new AdminApiError('', 0, 'SYNC_TRACKING_STOPPED');
    }
    const signal = AbortSignal.any([
      options.signal,
      AbortSignal.timeout(Math.max(1, Math.min(options.requestTimeoutMs ?? 10_000, remaining))),
    ]);
    let run: T;
    try {
      run = await options.read(signal);
    } catch (error) {
      options.signal.throwIfAborted();
      // Retry reads only. Permission/schema errors require operator attention.
      const transient =
        (error instanceof AdminApiError &&
          (error.statusCode === 0 || error.statusCode === 429 || error.statusCode >= 500)) ||
        error instanceof TypeError ||
        signal.aborted;
      if (!transient) throw error;
      failures = Math.min(4, failures + 1);
      waitMs = Math.min(10_000, (options.intervalMs ?? 1500) * 2 ** failures);
      continue;
    }
    options.signal.throwIfAborted();
    failures = 0;
    if (run.status !== 'RUNNING') return run;
    options.onProgress(run);
    // Schedule only after the previous read resolves; one request at a time.
    waitMs = options.intervalMs ?? (Date.now() - startedAt > 30_000 ? 3000 : 1500);
  }
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}
