import { NextRequest, NextResponse } from 'next/server';
import {
  getCustomerBearerToken,
  getCustomerSessionWithBearerToken,
  isCustomerSessionCsrfValid,
} from './customer-auth';
import {
  CUSTOMER_PROXY_MAX_BODY_BYTES,
  assertCustomerAuthOrigin,
  customerProxyGuardError,
  readBoundedCustomerBody,
} from './customer-auth-request';
import './workspace-env';

const API_ORIGIN =
  process.env.ADMIN_API_ORIGIN || process.env.INTERNAL_API_BASE_URL || 'http://127.0.0.1:3001';

const headers = {
  'Cache-Control': 'no-store, private',
  Vary: 'Cookie',
  'X-Content-Type-Options': 'nosniff',
};

async function proxyCheckoutPost(
  request: NextRequest,
  path: '/checkout/quote' | '/checkout',
  timeoutMs: number,
): Promise<NextResponse> {
  try {
    assertCustomerAuthOrigin(request);
    const authenticated = await getCustomerSessionWithBearerToken(request);
    if (!authenticated)
      return NextResponse.json(
        { error: { code: 'CUSTOMER_AUTH_REQUIRED' } },
        { status: 401, headers },
      );
    const { session, bearerToken } = authenticated;
    if (!isCustomerSessionCsrfValid(session, request.headers.get('x-csrf-token')))
      return NextResponse.json(
        { error: { code: 'CUSTOMER_CSRF_INVALID' } },
        { status: 403, headers },
      );

    const payload = await readBoundedCustomerBody(request, CUSTOMER_PROXY_MAX_BODY_BYTES);
    const target = new URL(path, API_ORIGIN);

    const res = await fetch(target, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${bearerToken}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: payload,
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });

    const body = await res.text();
    return new NextResponse(body, {
      status: res.status,
      headers: {
        ...headers,
        'content-type': res.headers.get('content-type') || 'application/json',
        ...(res.headers.get('x-request-id')
          ? { 'x-request-id': res.headers.get('x-request-id')! }
          : {}),
        ...(res.headers.get('retry-after') ? { 'Retry-After': res.headers.get('retry-after')! } : {}),
      },
    });
  } catch (error) {
    const guard = customerProxyGuardError(error);
    if (guard) return NextResponse.json({ error: { code: guard.code } }, { status: guard.status, headers });
    return NextResponse.json(
      { error: { code: 'WEBSITE_CHECKOUT_UNAVAILABLE' } },
      { status: 503, headers },
    );
  }
}

/**
 * Proxy POST /checkout/quote to Fastify API V1
 */
export async function proxyCheckoutQuote(request: NextRequest): Promise<NextResponse> {
  return proxyCheckoutPost(request, '/checkout/quote', 5000);
}

/**
 * Proxy POST /checkout to Fastify API V1
 */
export async function proxyCreateCheckout(request: NextRequest): Promise<NextResponse> {
  return proxyCheckoutPost(request, '/checkout', 8000);
}

/**
 * Proxy GET /checkout/:token to Fastify API V1
 */
export async function proxyGetCheckoutStatus(
  request: NextRequest,
  token: string,
): Promise<NextResponse> {
  try {
    const bearerToken = await getCustomerBearerToken(request);
    if (!bearerToken) {
      return NextResponse.json(
        { error: { code: 'CUSTOMER_AUTH_REQUIRED' } },
        { status: 401, headers },
      );
    }

    const target = new URL(`/checkout/${encodeURIComponent(token)}`, API_ORIGIN);

    const res = await fetch(target, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${bearerToken}`,
        accept: 'application/json',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });

    const body = await res.text();
    return new NextResponse(body, {
      status: res.status,
      headers: {
        ...headers,
        'content-type': res.headers.get('content-type') || 'application/json',
        ...(res.headers.get('x-request-id')
          ? { 'x-request-id': res.headers.get('x-request-id')! }
          : {}),
      },
    });
  } catch {
    return NextResponse.json(
      { error: { code: 'WEBSITE_CHECKOUT_UNAVAILABLE' } },
      { status: 503, headers },
    );
  }
}
