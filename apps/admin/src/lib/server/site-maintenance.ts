import {
  DEFAULT_WEBSITE_MAINTENANCE_MESSAGE,
  DEFAULT_WEBSITE_MAINTENANCE_TITLE,
  type PublicWebsiteMaintenanceDto,
} from '@sumistore/contracts';

const LOCAL_CACHE_TTL_MS = 2_000;
const FETCH_TIMEOUT_MS = 1_500;

let cachedState: { data: PublicWebsiteMaintenanceDto; expiresAt: number } | null = null;

export function defaultWebsiteMaintenanceState(): PublicWebsiteMaintenanceDto {
  return {
    enabled: false,
    title: DEFAULT_WEBSITE_MAINTENANCE_TITLE,
    message: DEFAULT_WEBSITE_MAINTENANCE_MESSAGE,
    expectedEndAt: null,
    updatedAt: null,
  };
}

export function invalidateLocalWebsiteMaintenanceCache(): void {
  cachedState = null;
}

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
export async function getPublicWebsiteMaintenance(options?: {
  bypassCache?: boolean;
}): Promise<PublicWebsiteMaintenanceDto> {
  if (!options?.bypassCache && cachedState && Date.now() < cachedState.expiresAt) {
    return cachedState.data;
  }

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
    const normalized: PublicWebsiteMaintenanceDto = {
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

    cachedState = {
      data: normalized,
      expiresAt: Date.now() + LOCAL_CACHE_TTL_MS,
    };
    return normalized;
  } catch {
    return defaultWebsiteMaintenanceState();
  }
}
