import { NextRequest, NextResponse } from 'next/server';
import {
  getCustomerBearerToken,
  getCustomerSessionWithBearerToken,
  isCustomerSessionCsrfValid,
} from './customer-auth';
import './workspace-env';

const API_ORIGIN =
  process.env.ADMIN_API_ORIGIN || process.env.INTERNAL_API_BASE_URL || 'http://127.0.0.1:3001';

const headers = {
  'Cache-Control': 'no-store, private',
  Vary: 'Cookie',
  'X-Content-Type-Options': 'nosniff',
};

/**
 * Proxy POST /checkout/quote to Fastify API V1
 */
export async function proxyCheckoutQuote(request: NextRequest): Promise<NextResponse> {
  try {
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

    const payload = await request.text();
    const target = new URL('/checkout/quote', API_ORIGIN);

    const res = await fetch(target, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${bearerToken}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: payload,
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
        ...(res.headers.get('retry-after') ? { 'Retry-After': res.headers.get('retry-after')! } : {}),
      },
    });
  } catch {
    return NextResponse.json(
      { error: { code: 'WEBSITE_CHECKOUT_UNAVAILABLE' } },
      { status: 503, headers },
    );
  }
}

/**
 * Proxy POST /checkout to Fastify API V1
 */
export async function proxyCreateCheckout(request: NextRequest): Promise<NextResponse> {
  try {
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

    const payload = await request.text();
    const target = new URL('/checkout', API_ORIGIN);

    const res = await fetch(target, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${bearerToken}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: payload,
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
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
  } catch {
    return NextResponse.json(
      { error: { code: 'WEBSITE_CHECKOUT_UNAVAILABLE' } },
      { status: 503, headers },
    );
  }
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
