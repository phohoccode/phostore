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
      method: request.method,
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

export async function proxyCustomerDownload(
  request: NextRequest,
  publicCode: string,
): Promise<NextResponse> {
  try {
    const authenticated = await getCustomerSessionWithBearerToken(request);
    if (!authenticated)
      return NextResponse.json(
        { error: { code: 'CUSTOMER_AUTH_REQUIRED' } },
        { status: 401, headers },
      );
    const { session, bearerToken: token } = authenticated;
    if (!isCustomerSessionCsrfValid(session, request.headers.get('x-csrf-token')))
      return NextResponse.json(
        { error: { code: 'CUSTOMER_CSRF_INVALID' } },
        { status: 403, headers },
      );
    const target = new URL(`/customer/orders/${encodeURIComponent(publicCode)}/download`, API_ORIGIN);
    const response = await fetch(target, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/zip')) {
      const arrayBuffer = await response.arrayBuffer();
      const disposition =
        response.headers.get('content-disposition') ||
        `attachment; filename="PhoStore_${publicCode}.zip"`;
      return new NextResponse(arrayBuffer, {
        status: 200,
        headers: {
          ...headers,
          'Content-Type': 'application/zip',
          'Content-Disposition': disposition,
          ...(response.headers.get('x-request-id')
            ? { 'x-request-id': response.headers.get('x-request-id')! }
            : {}),
        },
      });
    }

    const body = await response.text();
    return new NextResponse(body, {
      status: response.status,
      headers: {
        ...headers,
        'content-type': contentType || 'application/json',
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
