import { NextRequest } from 'next/server';

export const ADMIN_BFF_MAX_BODY_BYTES = 65_536;

export function routeKey(path: string[]): string {
  return path.join('/');
}

export function invalidAdminPath(path: string[]): boolean {
  return path.some(
    (segment) => segment.includes('..') || segment.includes('/') || segment.includes('\\'),
  );
}

export function hasBrowserAuthorization(request: NextRequest): boolean {
  return Boolean(request.headers.get('authorization'));
}

export function bodyTooLarge(request: NextRequest): boolean {
  const contentLength = Number(request.headers.get('content-length') || 0);
  return Number.isFinite(contentLength) && contentLength > ADMIN_BFF_MAX_BODY_BYTES;
}

export function getExpectedOrigin(request: NextRequest): string {
  const configured = process.env.ADMIN_ALLOWED_ORIGINS;
  if (!configured) return request.nextUrl.origin;

  const allowed = configured
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const requestOrigin = request.headers.get('origin');
  return requestOrigin && allowed.includes(requestOrigin)
    ? requestOrigin
    : allowed[0] || request.nextUrl.origin;
}

export function validateExactOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;

  try {
    return new URL(origin).origin === new URL(getExpectedOrigin(request)).origin;
  } catch {
    return false;
  }
}
