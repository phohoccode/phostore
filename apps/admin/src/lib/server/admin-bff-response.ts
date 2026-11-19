import { NextResponse } from 'next/server';
import {
  AdminServerApiError,
  AdminServerAuthError,
  AdminSessionSecurityError,
} from '@sumistore/admin-server';
import { AdminBffRequestError } from './admin-bff-json';

export function errorResponse(
  status: number,
  code: string,
  requestId: string,
  extra?: { reasonCodes?: string[]; retryAfterSeconds?: number },
): NextResponse {
  const headers = new Headers();
  headers.set('cache-control', 'no-store');
  headers.set('content-type', 'application/json');
  headers.set('x-request-id', requestId);
  if (extra?.retryAfterSeconds && extra.retryAfterSeconds > 0)
    headers.set('retry-after', String(Math.ceil(extra.retryAfterSeconds)));

  return NextResponse.json(
    {
      error: {
        code,
        ...(extra?.reasonCodes?.length ? { reasonCodes: extra.reasonCodes } : {}),
        ...(extra?.retryAfterSeconds && extra.retryAfterSeconds > 0
          ? { retryAfterSeconds: Math.ceil(extra.retryAfterSeconds) }
          : {}),
      },
      requestId,
    },
    { status, headers },
  );
}

export function successResponse<T>(
  data: T,
  requestId: string,
  extraHeaders?: HeadersInit,
): NextResponse {
  const headers = new Headers(extraHeaders);
  headers.set('cache-control', 'no-store');
  headers.set('content-type', 'application/json');
  headers.set('x-request-id', requestId);

  return NextResponse.json(
    {
      data,
      requestId,
    },
    { status: 200, headers },
  );
}

/** Every protected domain uses the same security and upstream error envelope. */
export function gatewayError(err: unknown, requestId: string): NextResponse {
  if (err instanceof AdminBffRequestError) return errorResponse(err.status, err.code, requestId);
  if (
    err instanceof AdminServerAuthError ||
    (err instanceof AdminSessionSecurityError && err.code.startsWith('SESSION_'))
  )
    return errorResponse(401, 'ADMIN_AUTH_REQUIRED', requestId);
  if (err instanceof AdminSessionSecurityError) return errorResponse(403, err.code, requestId);
  if (err instanceof AdminServerApiError)
    return errorResponse(err.statusCode, err.code, requestId, {
      reasonCodes: err.code === 'PUBLISH_VALIDATION_FAILED' ? err.reasonCodes : undefined,
      retryAfterSeconds: err.retryAfterSeconds,
    });
  return errorResponse(503, 'ADMIN_GATEWAY_ERROR', requestId);
}
