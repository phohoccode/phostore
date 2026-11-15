import { NextRequest } from 'next/server';

export const ADMIN_BFF_MAX_BODY_BYTES = 65_536;
export const ADMIN_BFF_IMAGE_MAX_BODY_BYTES = 5 * 1024 * 1024;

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

export function bodyTooLarge(request: NextRequest, maxBytes = ADMIN_BFF_MAX_BODY_BYTES): boolean {
  const contentLength = Number(request.headers.get('content-length') || 0);
  return Number.isFinite(contentLength) && contentLength > maxBytes;
}

/** Enforce bytes actually read, including chunked requests without Content-Length. */
export async function readBoundedAdminImage(
  request: NextRequest,
  maxBytes = ADMIN_BFF_IMAGE_MAX_BODY_BYTES,
): Promise<Uint8Array> {
  if (typeof request.arrayBuffer === 'function') {
    try {
      const ab = await request.arrayBuffer();
      if (ab.byteLength > maxBytes) {
        throw new Error('PRODUCT_IMAGE_TOO_LARGE');
      }
      return new Uint8Array(ab);
    } catch (err: unknown) {
      if (err instanceof Error && err.message === 'PRODUCT_IMAGE_TOO_LARGE') throw err;
    }
  }

  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      size += result.value.length;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error('PRODUCT_IMAGE_TOO_LARGE');
      }
      chunks.push(result.value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes;
  } finally {
    reader.releaseLock();
  }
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
