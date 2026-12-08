import {
  DEFAULT_WEBSITE_MAINTENANCE_MESSAGE,
  DEFAULT_WEBSITE_MAINTENANCE_TITLE,
  type PublicWebsiteMaintenanceDto,
} from '@sumistore/contracts';

const FETCH_TIMEOUT_MS = 1_500;

export function defaultWebsiteMaintenanceState(): PublicWebsiteMaintenanceDto {
  return {
    enabled: false,
    title: DEFAULT_WEBSITE_MAINTENANCE_TITLE,
    message: DEFAULT_WEBSITE_MAINTENANCE_MESSAGE,
    expectedEndAt: null,
    updatedAt: null,
  };
}

/** No-op kept for call-site compatibility; apps/api owns the authoritative in-memory cache with instant invalidation on write. */
export function invalidateLocalWebsiteMaintenanceCache(): void {}

function resolveApiOrigin(): string {
  return (
    process.env.INTERNAL_API_BASE_URL ||
    process.env.ADMIN_API_ORIGIN ||
    'http://127.0.0.1:3001'
  ).replace(/\/+$/, '');
}

/**
 * Reads the current public website maintenance state from the API service.
 * Fail-open by design: if the internal API is temporarily unreachable, returns `enabled: false`
 * so a transient network hiccup never accidentally locks out the storefront.
 */
export async function getPublicWebsiteMaintenance(_options?: {
  bypassCache?: boolean;
}): Promise<PublicWebsiteMaintenanceDto> {
  try {
    const response = await fetch(`${resolveApiOrigin()}/api/public/site-maintenance`, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (!response.ok) {
      return defaultWebsiteMaintenanceState();
    }

    const json = (await response.json()) as { data?: Partial<PublicWebsiteMaintenanceDto> };
    const payload = json?.data;
    return {
      enabled: Boolean(payload?.enabled),
      title:
        typeof payload?.title === 'string' && payload.title.trim().length > 0
          ? payload.title.trim()
          : DEFAULT_WEBSITE_MAINTENANCE_TITLE,
      message:
        typeof payload?.message === 'string' && payload.message.trim().length > 0
          ? payload.message.trim()
          : DEFAULT_WEBSITE_MAINTENANCE_MESSAGE,
      expectedEndAt:
        typeof payload?.expectedEndAt === 'string' && Number.isFinite(Date.parse(payload.expectedEndAt))
          ? payload.expectedEndAt
          : null,
      updatedAt: typeof payload?.updatedAt === 'string' ? payload.updatedAt : null,
    };
  } catch {
    return defaultWebsiteMaintenanceState();
  }
}
