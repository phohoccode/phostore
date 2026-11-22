import { NextRequest, NextResponse } from 'next/server';
import { catalogRateSourceHeader, signCatalogRateSource } from '@sumistore/config';
import './workspace-env';

const API_ORIGIN =
  process.env.ADMIN_API_ORIGIN || process.env.INTERNAL_API_BASE_URL || 'http://127.0.0.1:3001';

const defaultHeaders = {
  'X-Content-Type-Options': 'nosniff',
};

export class CatalogServerError extends Error {
  constructor() {
    super('CATALOG_API_UNAVAILABLE');
    this.name = 'CatalogServerError';
  }
}

export async function proxyPublicCatalog(
  request: NextRequest,
  catalogPath: string,
): Promise<NextResponse> {
  try {
    const cleanPath = catalogPath.replace(/^\//, '');
    const target = new URL(`/catalog/${cleanPath}`, API_ORIGIN);
    target.search = new URL(request.url).search;
    const source = process.env.RATE_LIMIT_CATALOG_TRUST_INGRESS === 'true'
      ? signCatalogRateSource(
          request.headers.get('x-forwarded-for'),
          Number(process.env.CUSTOMER_AUTH_TRUSTED_PROXY_HOPS ?? 0),
          process.env.RATE_LIMIT_KEY_SECRET ?? '',
        )
      : undefined;

    const res = await fetch(target, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...(source ? { [catalogRateSourceHeader]: source } : {}),
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });

    const body = await res.text();
    return new NextResponse(body, {
      status: res.status,
      headers: {
        ...defaultHeaders,
        // Inventory and publication state are mutable operational data. Do
        // not let a browser/CDN keep an old "available" snapshot after admin
        // disables a product or a supplier sync reports zero stock.
        'Cache-Control': 'no-store',
        'Content-Type': res.headers.get('content-type') || 'application/json',
        ...(res.headers.get('x-request-id')
          ? { 'x-request-id': res.headers.get('x-request-id')! }
          : {}),
        ...(res.headers.get('retry-after')
          ? { 'Retry-After': res.headers.get('retry-after')! }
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
export async function serverFetchPublicCatalog<T>(
  path: string,
  searchParams?: Record<string, string>,
): Promise<T | null> {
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
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });

    if (res.status === 404) return null;
    if (!res.ok) throw new CatalogServerError();

    const json = (await res.json()) as { data?: T };
    if (json.data === undefined || json.data === null) throw new CatalogServerError();
    return json.data;
  } catch {
    throw new CatalogServerError();
  }
}
