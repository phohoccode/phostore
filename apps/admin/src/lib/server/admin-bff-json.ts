import type { NextRequest } from 'next/server';
import { ADMIN_BFF_MAX_BODY_BYTES } from './admin-bff-policy';

export class AdminBffRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}
/** Limit bytes while streaming, including requests with no Content-Length. */
export async function readAdminJson(request: NextRequest): Promise<any> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > ADMIN_BFF_MAX_BODY_BYTES) {
        await reader.cancel();
        throw new AdminBffRequestError(413, 'BODY_TOO_LARGE');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
}
