/**
 * Customer First-Party API Client
 * Handles customer session, token redemption, order view, and authenticated ZIP downloads.
 * Strictly avoids token storage in localStorage/sessionStorage.
 */

import { CustomerOrderWebView } from '@sumistore/contracts';

export class CustomerApiError extends Error {
  code: string;
  status: number;
  requestId?: string;

  constructor(code: string, status: number, message?: string, requestId?: string) {
    super(message || code);
    this.name = 'CustomerApiError';
    this.code = code;
    this.status = status;
    this.requestId = requestId;
  }
}

export const isCustomerRetryable = (code: string) =>
  ['NETWORK_ERROR', 'SERVICE_UNAVAILABLE', 'INTERNAL_ERROR', 'RATE_LIMITED', 'CONFLICT'].includes(
    code,
  );

export const customerRetryDelay = (failures: number) =>
  Math.min(1000 * 2 ** Math.max(0, failures - 1), 8000);

function errorCodeForStatus(status: number, fallback: string): string {
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 410) return 'LINK_EXPIRED';
  if (status === 429) return 'RATE_LIMITED';
  if (status === 503) return 'SERVICE_UNAVAILABLE';
  if (status >= 500) return 'INTERNAL_ERROR';
  return fallback;
}

async function throwResponseError(res: Response, fallback: string): Promise<never> {
  const json = await res.json().catch(() => ({}));
  const requestId = typeof json?.requestId === 'string' ? json.requestId : undefined;
  let code =
    typeof json?.error?.code === 'string'
      ? json.error.code
      : errorCodeForStatus(res.status, fallback);
  if (code === 'SERVICE_UNAVAILABLE' && res.status !== 503) code = 'INTERNAL_ERROR';
  throw new CustomerApiError(code, res.status, undefined, requestId);
}

async function fetchOrNetworkError(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch {
    throw new CustomerApiError('NETWORK_ERROR', 0);
  }
}

/**
 * Fetch pre-session CSRF token from server
 */
export async function fetchCustomerSession(): Promise<string> {
  const res = await fetchOrNetworkError('/api/customer/session', {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
    cache: 'no-store',
  });

  if (!res.ok) await throwResponseError(res, 'INTERNAL_ERROR');

  const json = await res.json();
  const token = json?.data?.csrfToken;
  if (!token || typeof token !== 'string') {
    throw new CustomerApiError('INTERNAL_ERROR', 500);
  }
  return token;
}

/**
 * Redeem single-use token from Telegram Bot to receive HttpOnly session cookie
 */
export async function redeemCustomerLink(
  token: string,
  csrfToken: string,
): Promise<{ publicCode: string; redirectPath: string }> {
  const res = await fetchOrNetworkError('/api/customer/redeem', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-customer-csrf': csrfToken,
    },
    body: JSON.stringify({ token }),
  });

  if (!res.ok) await throwResponseError(res, 'INTERNAL_ERROR');

  const json = await res.json();
  const data = json?.data;
  if (!data?.publicCode || !data?.redirectPath) {
    throw new CustomerApiError('INTERNAL_ERROR', 500);
  }

  return {
    publicCode: data.publicCode,
    redirectPath: data.redirectPath,
  };
}

/**
 * Fetch Telegram-link order detail with its HttpOnly grant session cookie.
 */
export async function fetchCustomerLinkOrderDetail(publicCode: string): Promise<CustomerOrderWebView> {
  const res = await fetchOrNetworkError(`/api/customer/link-orders/${encodeURIComponent(publicCode)}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
    cache: 'no-store',
  });

  if (!res.ok) await throwResponseError(res, 'NOT_FOUND');

  const json = await res.json();
  const order = json?.data;
  if (!order || typeof order !== 'object') {
    throw new CustomerApiError('NOT_FOUND', 404);
  }

  return order as CustomerOrderWebView;
}

/**
 * Download authenticated ZIP file directly into browser blob without persistence
 */
/** @deprecated Use downloadCustomerLinkArtifact. */
export const downloadCustomerLinkZip = downloadCustomerLinkArtifact;

export async function downloadCustomerLinkArtifact(
  publicCode: string,
  csrfToken: string,
  options?: { forceZip?: boolean },
): Promise<{ blob: Blob; filename: string }> {
  const res = await fetchOrNetworkError(
    `/api/customer/link-orders/${encodeURIComponent(publicCode)}/download${options?.forceZip ? '?format=zip' : ''}`,
    {
      method: 'POST',
      headers: {
        'x-customer-csrf': csrfToken,
      },
    },
  );

  if (!res.ok) await throwResponseError(res, 'ZIP_UNAVAILABLE');

  // Parse filename from Content-Disposition header
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  let filename = match ? match[1] : `SumiStore_${publicCode}.zip`;
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (encoded?.[1]) { try { filename = decodeURIComponent(encoded[1]); } catch { /* Keep ASCII fallback. */ } }

  const blob = await res.blob();
  return { blob, filename };
}

/**
 * Trigger browser file save from Blob and immediately revoke object URL
 */
export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  }, 100);
}
