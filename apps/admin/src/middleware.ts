import { NextResponse, type NextRequest } from 'next/server';
import {
  computeRetryAfterSeconds,
  DEFAULT_ADMIN_SESSION_COOKIE,
  isCustomerWebApiPath,
  isMaintenanceExemptPath,
  MAINTENANCE_BYPASS_HINT_COOKIE,
} from '@/lib/maintenance-policy';
import { getPublicWebsiteMaintenance } from '@/lib/server/site-maintenance';

async function verifyAuthenticatedAdminSession(request: NextRequest): Promise<boolean> {
  const cookieName = process.env.ADMIN_SESSION_COOKIE_NAME || DEFAULT_ADMIN_SESSION_COOKIE;
  const adminCookieValue = request.cookies.get(cookieName)?.value;
  if (!adminCookieValue) return false;

  const cookieHeader = request.headers.get('cookie') ?? '';
  const port = process.env.PORT || '3000';
  const candidateOrigins = [`http://127.0.0.1:${port}`, request.nextUrl.origin];

  for (const origin of candidateOrigins) {
    try {
      const response = await fetch(`${origin}/api/admin/auth/session`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          cookie: cookieHeader,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(2_000),
      });
      if (!response.ok) continue;
      const json = (await response.json()) as {
        data?: { authenticated?: boolean };
        authenticated?: boolean;
      };
      return Boolean(json?.data?.authenticated ?? json?.authenticated);
    } catch {
      // Try fallback origin
    }
  }

  return false;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Never intercept exempt routes (/admin/*, /api/admin/*, /policies/*, /support/complaints, health, assets).
  // Strip any client-supplied internal maintenance payload header so /maintenance cannot be spoofed.
  if (isMaintenanceExemptPath(pathname)) {
    if (request.headers.has('x-site-maintenance-payload')) {
      const cleaned = new Headers(request.headers);
      cleaned.delete('x-site-maintenance-payload');
      return NextResponse.next({ request: { headers: cleaned } });
    }
    return NextResponse.next();
  }

  const maintenance = await getPublicWebsiteMaintenance();

  if (!maintenance.enabled) {
    const response = NextResponse.next();
    // Clean up admin bypass banner hint cookie once maintenance is turned off
    if (request.cookies.has(MAINTENANCE_BYPASS_HINT_COOKIE)) {
      response.cookies.delete(MAINTENANCE_BYPASS_HINT_COOKIE);
    }
    return response;
  }

  // Maintenance is ON: allow authenticated Admins to bypass and inspect the storefront
  const isAdminBypass = await verifyAuthenticatedAdminSession(request);
  if (isAdminBypass) {
    const response = NextResponse.next();
    response.headers.set('x-site-maintenance-admin-bypass', '1');
    response.cookies.set(MAINTENANCE_BYPASS_HINT_COOKIE, '1', {
      path: '/',
      sameSite: 'lax',
      httpOnly: false,
      maxAge: 300,
    });
    return response;
  }

  const retryAfter = String(computeRetryAfterSeconds(maintenance.expectedEndAt));

  // Block customer-facing Web API calls immediately with 503 JSON
  if (isCustomerWebApiPath(pathname)) {
    return NextResponse.json(
      {
        error: {
          code: 'WEBSITE_MAINTENANCE',
          title: maintenance.title,
          message: maintenance.message,
          expectedEndAt: maintenance.expectedEndAt,
        },
      },
      {
        status: 503,
        headers: {
          'cache-control': 'no-store',
          'retry-after': retryAfter,
          'x-robots-tag': 'noindex, nofollow',
        },
      },
    );
  }

  // Rewrite customer storefront pages internally to /maintenance with HTTP 503 (preserving original URL for SEO).
  // Forward the already-fetched maintenance payload so /maintenance renders immediately without a second fetch.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-site-maintenance-payload', encodeURIComponent(JSON.stringify(maintenance)));
  const maintenanceUrl = new URL('/maintenance', request.url);
  const response = NextResponse.rewrite(maintenanceUrl, {
    request: { headers: requestHeaders },
    status: 503,
    headers: {
      'cache-control': 'no-store',
      'retry-after': retryAfter,
      'x-robots-tag': 'noindex, nofollow',
    },
  });
  if (request.cookies.has(MAINTENANCE_BYPASS_HINT_COOKIE)) {
    response.cookies.delete(MAINTENANCE_BYPASS_HINT_COOKIE);
  }
  return response;
}

export const config = {
  matcher: [
    /*
     * Run on all paths except Next static/image internals and common binary/static assets.
     */
    '/((?!_next/static|_next/image|icons/|favicon\\.ico|icon\\.svg|manifest\\.webmanifest|offline\\.html|sw\\.js|robots\\.txt|sitemap\\.xml).*)',
  ],
};
