import { NextRequest, NextResponse } from 'next/server';
import { getCustomerBearerToken } from './customer-auth';
import './workspace-env';

const API_ORIGIN =
  process.env.ADMIN_API_ORIGIN || process.env.INTERNAL_API_BASE_URL || 'http://127.0.0.1:3001';
const headers = {
  'Cache-Control': 'no-store, private',
  Vary: 'Cookie',
  'X-Content-Type-Options': 'nosniff',
};

export async function proxyCustomerApi(request: NextRequest, path: string): Promise<NextResponse> {
  try {
    const token = await getCustomerBearerToken(request);
    if (!token)
      return NextResponse.json(
        { error: { code: 'CUSTOMER_AUTH_REQUIRED' } },
        { status: 401, headers },
      );
    const target = new URL(`/customer/${path.replace(/^\//, '')}`, API_ORIGIN);
    target.search = new URL(request.url).search;
    const response = await fetch(target, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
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
      { error: { code: 'CUSTOMER_API_UNAVAILABLE' } },
      { status: 503, headers },
    );
  }
}
