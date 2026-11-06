/**
 * Customer First-Party API Client
 * Handles customer session, token redemption, order view, and authenticated ZIP downloads.
 * Strictly avoids token storage in localStorage/sessionStorage.
 */

import { CustomerOrderWebView } from '@sumistore/contracts';

export class CustomerApiError extends Error {
  code: string;
  status: number;

  constructor(code: string, status: number, message?: string) {
    super(message || code);
    this.name = 'CustomerApiError';
    this.code = code;
    this.status = status;
  }
}

/**
 * Fetch pre-session CSRF token from server
 */
export async function fetchCustomerSession(): Promise<string> {
  const res = await fetch('/api/customer/session', {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
    cache: 'no-store',
  });

  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    const code = json?.error?.code || 'SERVICE_UNAVAILABLE';
    throw new CustomerApiError(code, res.status);
  }

  const json = await res.json();
  const token = json?.data?.csrfToken;
  if (!token || typeof token !== 'string') {
    throw new CustomerApiError('SERVICE_UNAVAILABLE', 500);
  }
  return token;
}

/**
 * Redeem single-use token from Telegram Bot to receive HttpOnly session cookie
 */
export async function redeemCustomerLink(
  token: string,
  csrfToken: string
): Promise<{ publicCode: string; redirectPath: string }> {
  const res = await fetch('/api/customer/redeem', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-customer-csrf': csrfToken,
    },
    body: JSON.stringify({ token }),
  });

  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    const code = json?.error?.code || 'SERVICE_UNAVAILABLE';
    throw new CustomerApiError(code, res.status);
  }

  const json = await res.json();
  const data = json?.data;
  if (!data?.publicCode || !data?.redirectPath) {
    throw new CustomerApiError('SERVICE_UNAVAILABLE', 500);
  }

  return {
    publicCode: data.publicCode,
    redirectPath: data.redirectPath,
  };
}

/**
 * Fetch customer order detail with HttpOnly session cookie
 */
export async function fetchCustomerOrderDetail(
  publicCode: string
): Promise<CustomerOrderWebView> {
  const res = await fetch(`/api/customer/orders/${encodeURIComponent(publicCode)}`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
    cache: 'no-store',
  });

  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    const code = json?.error?.code || 'NOT_FOUND';
    throw new CustomerApiError(code, res.status);
  }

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
export async function downloadCustomerZip(
  publicCode: string,
  csrfToken: string
): Promise<{ blob: Blob; filename: string }> {
  const res = await fetch(
    `/api/customer/orders/${encodeURIComponent(publicCode)}/download`,
    {
      method: 'POST',
      headers: {
        'x-customer-csrf': csrfToken,
      },
    }
  );

  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    const code = json?.error?.code || 'ZIP_UNAVAILABLE';
    throw new CustomerApiError(code, res.status);
  }

  // Parse filename from Content-Disposition header
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match ? match[1] : `SumiStore_${publicCode}.zip`;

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
