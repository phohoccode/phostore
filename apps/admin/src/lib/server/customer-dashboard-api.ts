import { CUSTOMER_DOWNLOAD_MAX_BYTES } from '@sumistore/fulfillment/zip-delivery';
import { NextRequest, NextResponse } from 'next/server';
import {
  getCustomerBearerToken,
  getCustomerSessionWithBearerToken,
  isCustomerSessionCsrfValid,
} from './customer-auth';
import { assertCustomerAuthOrigin, customerProxyGuardError } from './customer-auth-request';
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
    if (request.nextUrl.searchParams.get('format') === 'zip') target.searchParams.set('format', 'zip');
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
  } catch (error) {
    const guard = customerProxyGuardError(error);
    if (guard) return NextResponse.json({ error: { code: guard.code } }, { status: guard.status, headers });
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
    assertCustomerAuthOrigin(request);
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
    if (request.nextUrl.searchParams.get('format') === 'zip') target.searchParams.set('format', 'zip');
    const response = await fetch(target, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });

    const contentType = response.headers.get('content-type') || '';
    if (response.ok && response.headers.get('content-disposition')?.startsWith('attachment;')) {
      if (!response.body) throw new Error('EMPTY_ARTIFACT');
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.byteLength;
          if (size > CUSTOMER_DOWNLOAD_MAX_BYTES) { await reader.cancel(); throw new Error('DOWNLOAD_TOO_LARGE'); }
          chunks.push(part.value);
        }
      } finally { reader.releaseLock(); }
      const arrayBuffer = new Uint8Array(Buffer.concat(chunks));
      const disposition =
        response.headers.get('content-disposition') ||
        `attachment; filename="PhoStore_${publicCode}.zip"`;
      return new NextResponse(arrayBuffer, {
        status: 200,
        headers: {
          ...headers,
          'Content-Type': contentType || 'application/octet-stream',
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
  } catch (error) {
    const guard = customerProxyGuardError(error);
    if (guard) return NextResponse.json({ error: { code: guard.code } }, { status: guard.status, headers });
    return NextResponse.json(
      { error: { code: 'CUSTOMER_API_UNAVAILABLE' } },
      { status: 503, headers },
    );
  }
}
