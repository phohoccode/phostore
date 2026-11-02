import { SumistoreClient, type FetchLike, type ReadOnlySummary } from './index.js';
export type DiagnosticResult = { exitCode: 0 | 1 | 2; results: ReadOnlySummary[]; status?: string };
export async function runReadOnlyDiagnostic(
  args: string[],
  env: NodeJS.ProcessEnv,
  fetchImpl?: FetchLike,
): Promise<DiagnosticResult> {
  if (!args.includes('--live-read-only'))
    return { exitCode: 2, results: [], status: 'blocked_missing_consent_flag' };
  if (env.LIVE_READ_ONLY_CONSENT?.toLowerCase() !== 'true')
    return { exitCode: 2, results: [], status: 'blocked_missing_env_consent' };
  if (!env.SUMISTORE_PARTNER_API_KEY || /^replace_me/i.test(env.SUMISTORE_PARTNER_API_KEY))
    return { exitCode: 2, results: [], status: 'blocked_missing_supplier_key' };
  if (
    env.SUMISTORE_BASE_URL &&
    env.SUMISTORE_BASE_URL.replace(/\/$/, '') !== 'https://sumistore.me'
  )
    return { exitCode: 2, results: [], status: 'blocked_unapproved_supplier_origin' };
  const timeoutMs = Number(env.SUMISTORE_REQUEST_TIMEOUT_MS ?? 10000);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000)
    return { exitCode: 2, results: [], status: 'blocked_invalid_timeout' };
  const client = new SumistoreClient({
    liveReadOnly: true,
    apiKey: env.SUMISTORE_PARTNER_API_KEY,
    timeoutMs,
    ...(fetchImpl ? { fetchImpl } : {}),
  });
  const results = await client.diagnostics();
  return { exitCode: results.some((result) => result.status === 'error') ? 1 : 0, results };
}
