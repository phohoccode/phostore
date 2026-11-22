import type { Pool } from 'pg';

export type AdvisoryLockResult<T> = {
  acquired: boolean;
  value?: T;
};

export type AdvisoryLockContext = {
  signal: AbortSignal;
  assertHeld: () => void;
};

/** Run one cross-process maintenance pass while holding a PostgreSQL session lock. */
export async function withAdvisoryLock<T>(
  pool: Pool,
  name: string,
  work: (context: AdvisoryLockContext) => Promise<T>,
): Promise<AdvisoryLockResult<T>> {
  const client = await pool.connect();
  let acquired = false;
  let releaseError: Error | undefined;
  let result: AdvisoryLockResult<T> | undefined;
  let workError: unknown;
  let failed = false;
  const controller = new AbortController();
  const onClientError = () => controller.abort();
  client.on('error', onClientError);
  try {
    try {
      acquired = Boolean(
        (
          await client.query(
            "SELECT pg_try_advisory_lock(hashtextextended('sumistore:' || $1 || ':' || current_schema(), 0)) AS acquired",
            [name],
          )
        ).rows[0]?.acquired,
      );
    } catch (error) {
      releaseError = error instanceof Error ? error : new Error('ADVISORY_LOCK_FAILED');
      throw error;
    }
    if (!acquired) {
      result = { acquired: false };
    } else {
      const context: AdvisoryLockContext = {
        signal: controller.signal,
        assertHeld: () => {
          if (controller.signal.aborted) throw new Error('ADVISORY_LOCK_LOST');
        },
      };
      result = { acquired: true, value: await work(context) };
    }
  } catch (error) {
    failed = true;
    workError = error;
  } finally {
    if (acquired) {
      try {
        await client.query(
          "SELECT pg_advisory_unlock(hashtextextended('sumistore:' || $1 || ':' || current_schema(), 0))",
          [name],
        );
      } catch (error) {
        releaseError = error instanceof Error ? error : new Error('ADVISORY_UNLOCK_FAILED');
      }
    }
    client.release(releaseError);
    client.removeListener('error', onClientError);
  }
  if (releaseError && !failed) throw releaseError;
  if (failed) throw workError;
  return result!;
}
