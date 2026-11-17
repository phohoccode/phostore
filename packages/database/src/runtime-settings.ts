import type { Pool } from 'pg';

/**
 * Reads an optional admin override. Missing or malformed rows deliberately
 * fall back to the environment default supplied by the caller.
 */
export async function readBooleanRuntimeSetting(
  pool: Pick<Pool, 'query'>,
  key: string,
  fallback: boolean,
): Promise<boolean> {
  const row = (await pool.query('SELECT value FROM settings WHERE key=$1 LIMIT 1', [key])).rows[0];
  const value = row?.value;
  if (!value || typeof value !== 'object' || !('enabled' in value)) return fallback;
  const enabled = (value as { enabled?: unknown }).enabled;
  return typeof enabled === 'boolean' ? enabled : fallback;
}
