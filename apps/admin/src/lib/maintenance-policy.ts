/**
 * Pure routing & HTTP policy helpers for Website Maintenance Mode.
 * Shared between Next.js Edge middleware, server components, and unit tests.
 */

export const MAINTENANCE_BYPASS_HINT_COOKIE = 'phostore_maint_admin_bypass';
export const DEFAULT_ADMIN_SESSION_COOKIE = 'sumistore_admin_sid';
export const DEFAULT_RETRY_AFTER_SECONDS = 1800;
const MIN_RETRY_AFTER_SECONDS = 60;
const MAX_RETRY_AFTER_SECONDS = 86_400;

const STATIC_EXACT_PATHS = new Set([
  '/favicon.ico',
  '/icon.svg',
  '/manifest.webmanifest',
  '/offline.html',
  '/sw.js',
  '/robots.txt',
  '/sitemap.xml',
]);

const EXEMPT_PREFIXES = [
  '/_next/',
  '/icons/',
  '/admin',
  '/api/admin',
  '/api/ready',
  '/api/health',
  '/api/site-maintenance',
  '/policies',
  '/support/complaints',
  '/maintenance',
] as const;

function matchesSegmentPrefix(pathname: string, prefix: string): boolean {
  if (prefix.endsWith('/')) {
    return pathname.startsWith(prefix);
  }
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Returns true if the pathname MUST stay accessible even when Website Maintenance Mode is ON:
 * - Admin panel (/admin/*) and Admin BFF (/api/admin/*)
 * - Health/readiness and maintenance status probes (/api/ready, /api/health, /api/site-maintenance)
 * - Legal & compliance pages (/policies/*, /support/complaints)
 * - Maintenance screen itself (/maintenance)
 * - Static & PWA assets
 */
export function isMaintenanceExemptPath(rawPathname: string): boolean {
  const pathname = rawPathname || '/';
  if (STATIC_EXACT_PATHS.has(pathname)) return true;
  for (const prefix of EXEMPT_PREFIXES) {
    if (matchesSegmentPrefix(pathname, prefix)) return true;
  }
  return false;
}

/**
 * Returns true for customer-facing web API routes that should return HTTP 503 JSON
 * (instead of rewriting to the HTML maintenance page) when Website Maintenance Mode is ON.
 */
export function isCustomerWebApiPath(rawPathname: string): boolean {
  const pathname = rawPathname || '/';
  if (isMaintenanceExemptPath(pathname)) return false;
  return pathname === '/api' || pathname.startsWith('/api/');
}

/**
 * Computes HTTP Retry-After (seconds) based on optional expectedEndAt timestamp.
 */
export function computeRetryAfterSeconds(
  expectedEndAt: string | null | undefined,
  nowMs = Date.now(),
): number {
  if (!expectedEndAt) return DEFAULT_RETRY_AFTER_SECONDS;
  const targetMs = Date.parse(expectedEndAt);
  if (!Number.isFinite(targetMs)) return DEFAULT_RETRY_AFTER_SECONDS;
  const diffSeconds = Math.ceil((targetMs - nowMs) / 1000);
  if (diffSeconds <= 0) return MIN_RETRY_AFTER_SECONDS;
  return Math.max(MIN_RETRY_AFTER_SECONDS, Math.min(MAX_RETRY_AFTER_SECONDS, diffSeconds));
}
