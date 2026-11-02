import type { FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { AdminIdentity } from './server.js';
export function createSupabaseAdminVerifier(options: {
  supabaseUrl?: string | undefined;
  serviceKey?: string | undefined;
  pool: Pool;
  allowlist?: string | undefined;
  fetchImpl?: typeof fetch;
}) {
  const allowed = new Set(
    (options.allowlist ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  let url: URL | undefined;
  try {
    if (options.supabaseUrl) {
      const parsed = new URL(options.supabaseUrl);
      if (
        parsed.protocol === 'https:' &&
        parsed.hostname.endsWith('.supabase.co') &&
        !parsed.username &&
        !parsed.password
      )
        url = new URL('/auth/v1/user', parsed.origin);
    }
  } catch {
    /* fail closed */
  }
  return async (request: FastifyRequest): Promise<AdminIdentity | null> => {
    const auth = request.headers.authorization;
    if (
      !url ||
      !options.serviceKey ||
      options.serviceKey.startsWith('replace_me') ||
      !auth ||
      !/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(auth)
    )
      return null;
    try {
      const response = await (options.fetchImpl ?? fetch)(url, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(3000),
        headers: { authorization: auth, apikey: options.serviceKey },
      });
      if (!response.ok) return null;
      const text = await response.text();
      if (text.length > 65536) return null;
      const user = JSON.parse(text) as { id?: unknown };
      if (
        typeof user.id !== 'string' ||
        !/^[0-9a-f-]{36}$/i.test(user.id) ||
        (allowed.size > 0 && !allowed.has(user.id))
      )
        return null;
      const admin = (
        await options.pool.query(
          "SELECT role FROM admin_users WHERE auth_subject=$1 AND active=true AND role IN ('OWNER','ADMIN')",
          [user.id],
        )
      ).rows[0];
      if (!admin) return null;
      return { subject: user.id, role: admin.role === 'OWNER' ? 'owner' : 'admin' };
    } catch {
      return null;
    }
  };
}
