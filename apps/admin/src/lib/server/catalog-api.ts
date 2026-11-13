import { NextRequest, NextResponse } from 'next/server';
import './workspace-env';

const API_ORIGIN =
  process.env.ADMIN_API_ORIGIN || process.env.INTERNAL_API_BASE_URL || 'http://127.0.0.1:3001';

const defaultHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'public, max-age=30, stale-while-revalidate=60',
};

export async function proxyPublicCatalog(
  request: NextRequest,
  catalogPath: string,
): Promise<NextResponse> {
  try {
    const cleanPath = catalogPath.replace(/^\//, '');
    const target = new URL(`/catalog/${cleanPath}`, API_ORIGIN);
    target.search = new URL(request.url).search;

    const res = await fetch(target, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      next: { revalidate: 30 },
      signal: AbortSignal.timeout(5000),
    });

    const body = await res.text();
    return new NextResponse(body, {
      status: res.status,
      headers: {
        ...defaultHeaders,
        'Content-Type': res.headers.get('content-type') || 'application/json',
        ...(res.headers.get('x-request-id')
          ? { 'x-request-id': res.headers.get('x-request-id')! }
          : {}),
      },
    });
  } catch {
    return NextResponse.json(
      { error: { code: 'CATALOG_API_UNAVAILABLE' } },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

/**
 * Server-side Direct Fetcher cho Server Components / SSR
 */
export async function serverFetchPublicCatalog<T>(path: string, searchParams?: Record<string, string>): Promise<T | null> {
  try {
    const cleanPath = path.replace(/^\//, '');
    const target = new URL(`/catalog/${cleanPath}`, API_ORIGIN);
    if (searchParams) {
      for (const [key, val] of Object.entries(searchParams)) {
        if (val !== undefined && val !== null && val !== '') {
          target.searchParams.set(key, val);
        }
      }
    }

    const res = await fetch(target, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      next: { revalidate: 30 },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      return null;
    }

    const json = (await res.json()) as { data?: T };
    return json.data ?? null;
  } catch {
    return null;
  }
}
