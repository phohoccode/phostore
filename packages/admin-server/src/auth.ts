export type AdminAccessToken = {
  accessToken: string;
  expiresAt?: number | undefined;
};

export type AdminSession = AdminAccessToken & {
  source: 'SERVER_SESSION';
};

/** Server-side credential adapter. Never pass these tokens to browser code. */
export type AdminSessionSource = {
  getAccessToken(): Promise<AdminAccessToken | string | null>;
  refresh?(): Promise<AdminAccessToken | string | null>;
  signOut?(): Promise<void>;
};

export class AdminServerAuthError extends Error {
  readonly code = 'ADMIN_AUTH_REQUIRED';
  readonly statusCode = 401;
  constructor(readonly requestId: string | null = null) {
    super('ADMIN_AUTH_REQUIRED');
  }
}

export class AdminServerApiError extends Error {
  constructor(
    readonly code: string,
    readonly statusCode: number,
    readonly requestId: string | null,
    readonly reasonCodes: string[] = [],
    readonly retryAfterSeconds = 0,
  ) {
    super(code);
  }
}

const accessTokenPattern = /^[A-Za-z0-9._~-]{20,8192}$/;

export const normalizeSession = (value: AdminAccessToken | string | null): AdminSession | null => {
  if (value === null) return null;
  const session = typeof value === 'string' ? { accessToken: value } : value;
  if (!session || !accessTokenPattern.test(session.accessToken)) return null;
  return { ...session, source: 'SERVER_SESSION' };
};

export async function getAdminSession(source: AdminSessionSource): Promise<AdminSession | null> {
  return normalizeSession(await source.getAccessToken());
}

export async function requireAdmin(source: AdminSessionSource): Promise<AdminSession> {
  const session = await getAdminSession(source);
  if (!session) throw new AdminServerAuthError();
  return session;
}

export async function signOutAdmin(source: AdminSessionSource): Promise<void> {
  await source.signOut?.();
}
