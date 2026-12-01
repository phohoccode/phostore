import type { NextRequest, NextResponse } from 'next/server';
import {
  authenticateAndEstablishSession,
  revokeSession,
  getSession,
  getSessionCsrfToken,
} from './session';
import { validateExactOrigin } from './admin-bff-policy';
import { readAdminJson, AdminBffRequestError } from './admin-bff-json';
import { errorResponse, successResponse } from './admin-bff-response';
import {
  assertCustomerRateLimit,
  customerRateLimitKey,
  digestAuthToken,
  enforceCustomerRateLimit,
  getCustomerAuthRepo,
} from './customer-auth';

async function enforceAdminLoginRateLimit(request: NextRequest, email: string): Promise<void> {
  const ipKey = customerRateLimitKey(request, 'admin-login');
  const emailKey = `admin-login-email:${digestAuthToken(email.trim().toLowerCase())}`;
  if (process.env.DATABASE_URL) {
    try {
      await enforceCustomerRateLimit(request, 'admin-login', 12);
      await getCustomerAuthRepo().consumeRateLimit(emailKey, 12);
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'AUTH_RATE_LIMITED' || code === 'AUTH_PROXY_CONFIG_INVALID') throw error;
      throw new Error('AUTH_DATABASE_UNAVAILABLE');
    }
    return;
  }
  if (process.env.NODE_ENV === 'production') throw new Error('AUTH_DATABASE_UNAVAILABLE');
  assertCustomerRateLimit(ipKey);
  assertCustomerRateLimit(emailKey);
}

export async function dispatchAdminAuth(
  request: NextRequest,
  key: string,
  requestId: string,
): Promise<NextResponse | null> {
  if (request.method === 'GET') {
    if (key === 'auth/session') {
      try {
        const session = await getSession(request);
        if (!session) {
          return successResponse({ authenticated: false }, requestId);
        }
        const csrfToken = await getSessionCsrfToken(request);
        return successResponse(
          {
            authenticated: true,
            csrfToken: csrfToken || undefined,
            user: {
              subject: session.subject,
              role: session.role,
            },
          },
          requestId,
        );
      } catch {
        return errorResponse(503, 'AUTH_DATABASE_UNAVAILABLE', requestId);
      }
    }

    return null;
  }
  if (request.method !== 'POST') return null;
  if (key === 'auth/login') {
    // Check Origin
    if (!validateExactOrigin(request)) {
      return errorResponse(403, 'ORIGIN_INVALID', requestId);
    }

    try {
      const contentType = request.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return errorResponse(400, 'INVALID_CONTENT_TYPE', requestId);
      }

      const body = await readAdminJson(request);
      if (!body || typeof body !== 'object') {
        return errorResponse(400, 'INVALID_REQUEST_BODY', requestId);
      }

      // G-01: Prohibit token injection from client
      if ('token' in body) {
        return errorResponse(400, 'TOKEN_INJECTION_PROHIBITED', requestId);
      }

      const { email, password, rememberMe } = body as {
        email?: unknown;
        password?: unknown;
        rememberMe?: unknown;
      };
      if (typeof email !== 'string' || typeof password !== 'string') {
        return errorResponse(400, 'CREDENTIALS_REQUIRED', requestId);
      }

      if (rememberMe !== undefined && typeof rememberMe !== 'boolean') {
        return errorResponse(400, 'INVALID_SESSION_PREFERENCE', requestId);
      }
      await enforceAdminLoginRateLimit(request, email);
      const loginResult = await authenticateAndEstablishSession({ email, password, rememberMe });

      const responseHeaders = new Headers();
      responseHeaders.append('set-cookie', loginResult.sessionCookie);
      responseHeaders.append('set-cookie', loginResult.csrfCookie);

      return successResponse(
        {
          user: loginResult.user,
          csrfToken: loginResult.csrfToken,
          expiresAt: loginResult.expiresAt,
        },
        requestId,
        responseHeaders,
      );
    } catch (err: unknown) {
      if (err instanceof AdminBffRequestError)
        return errorResponse(err.status, err.code, requestId);
      const msg = err instanceof Error ? err.message : 'AUTH_FAILED';
      const status =
        msg === 'AUTH_RATE_LIMITED'
          ? 429
          : msg === 'AUTH_PROXY_CONFIG_INVALID'
            ? 503
            : msg === 'INVALID_CREDENTIALS'
              ? 401
              : msg === 'ADMIN_ACCESS_DENIED'
                ? 403
                : msg === 'AUTH_PROVIDER_UNCONFIGURED' ||
                    msg === 'AUTH_PROVIDER_UNAVAILABLE' ||
                    msg === 'AUTH_PROVIDER_MALFORMED_RESPONSE' ||
                    msg === 'AUTH_DATABASE_UNAVAILABLE' ||
                    msg === 'BACKEND_MEMBERSHIP_CHECK_FAILED'
                  ? 503
                  : 400;
      return errorResponse(status, msg, requestId);
    }
  }

  // --- AUTH LOGOUT ---
  if (key === 'auth/logout') {
    if (!validateExactOrigin(request)) {
      return errorResponse(403, 'ORIGIN_INVALID', requestId);
    }

    try {
      const expiredCookies = await revokeSession(request);
      const responseHeaders = new Headers();
      for (const cookie of expiredCookies) {
        responseHeaders.append('set-cookie', cookie);
      }
      return successResponse({ success: true }, requestId, responseHeaders);
    } catch {
      return errorResponse(503, 'AUTH_DATABASE_UNAVAILABLE', requestId);
    }
  }

  return null;
}
