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

/**
 * Proxy GET requests to customer wallet routes on Fastify API V1
 */
export async function proxyCustomerWalletGet(
  request: NextRequest,
  path: string,
): Promise<NextResponse> {
  try {
    const token = await getCustomerBearerToken(request);
    if (!token) {
      return NextResponse.json(
        { error: { code: 'CUSTOMER_AUTH_REQUIRED' } },
        { status: 401, headers },
      );
    }
    const target = new URL(`/customer/${path.replace(/^\//, '')}`, API_ORIGIN);
    target.search = new URL(request.url).search;

    const response = await fetch(target, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/json',
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });

    const body = await response.text();
    return new NextResponse(body, {
      status: response.status,
      headers: {
        ...headers,
        'content-type': response.headers.get('content-type') || 'application/json',
        ...(response.headers.get('x-request-id')
          ? { 'x-request-id': response.headers.get('x-request-id')! }
          : {}),
      },
    });
  } catch {
    return NextResponse.json(
      { error: { code: 'CUSTOMER_WALLET_UNAVAILABLE' } },
      { status: 503, headers },
    );
  }
}

/**
 * Proxy POST requests to customer wallet routes on Fastify API V1 (requires CSRF validation)
 */
export async function proxyCustomerWalletPost(
  request: NextRequest,
  path: string,
): Promise<NextResponse> {
  try {
    assertCustomerAuthOrigin(request);
    const authenticated = await getCustomerSessionWithBearerToken(request);
    if (!authenticated) {
      return NextResponse.json(
        { error: { code: 'CUSTOMER_AUTH_REQUIRED' } },
        { status: 401, headers },
      );
    }
    const { session, bearerToken } = authenticated;
    if (!isCustomerSessionCsrfValid(session, request.headers.get('x-csrf-token'))) {
      return NextResponse.json(
        { error: { code: 'CUSTOMER_CSRF_INVALID' } },
        { status: 403, headers },
      );
    }

    const payload = await readBoundedCustomerBody(request, CUSTOMER_PROXY_MAX_BODY_BYTES);
    const target = new URL(`/customer/${path.replace(/^\//, '')}`, API_ORIGIN);

    const response = await fetch(target, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${bearerToken}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: payload,
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });

    const body = await response.text();
    return new NextResponse(body, {
      status: response.status,
      headers: {
        ...headers,
        'content-type': response.headers.get('content-type') || 'application/json',
        ...(response.headers.get('x-request-id')
          ? { 'x-request-id': response.headers.get('x-request-id')! }
          : {}),
        ...(response.headers.get('retry-after') ? { 'Retry-After': response.headers.get('retry-after')! } : {}),
      },
    });
  } catch (error) {
    const guard = customerProxyGuardError(error);
    if (guard) return NextResponse.json({ error: { code: guard.code } }, { status: guard.status, headers });
    return NextResponse.json(
      { error: { code: 'CUSTOMER_WALLET_UNAVAILABLE' } },
      { status: 503, headers },
    );
  }
}
