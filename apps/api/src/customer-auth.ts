import type { FastifyRequest } from 'fastify';
import { createHash } from 'node:crypto';
import { CustomerIdentityRepository } from '@sumistore/database';
import type { Pool } from 'pg';
import type { CustomerVerification } from './server.js';

export function createCustomerVerifier(input: {
  supabaseUrl?: string | undefined;
  anonKey?: string | undefined;
  pool: Pick<Pool, 'query' | 'connect'>;
}): (request: FastifyRequest) => Promise<CustomerVerification> {
  const repo = new CustomerIdentityRepository(input.pool);
  const inFlight = new Map<string, Promise<CustomerVerification>>();
  return async (request) => {
    const header = request.headers.authorization;
    if (!input.supabaseUrl || !input.anonKey) return { denied: 'UNAVAILABLE' };
    if (!header || !/^Bearer\s+\S+$/i.test(header)) return null;
    const supabaseUrl = input.supabaseUrl;
    const anonKey = input.anonKey;
    const tokenKey = createHash('sha256').update(header).digest('hex');
    const existing = inFlight.get(tokenKey);
    if (existing) return existing;
    const verification = verify(header).finally(() => {
      if (inFlight.get(tokenKey) === verification) inFlight.delete(tokenKey);
    });
    inFlight.set(tokenKey, verification);
    return verification;
    async function verify(authorization: string): Promise<CustomerVerification> {
      try {
        const response = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/user`, {
          headers: { apikey: anonKey, authorization },
          cache: 'no-store',
          signal: AbortSignal.timeout(5000),
        });
        if (response.status >= 500 || response.status === 429) return { denied: 'UNAVAILABLE' };
        if (!response.ok) return null;
        const user = (await response.json()) as { id?: string; email?: string | null };
        if (!user.id) return null;
        const identity = await repo.getSupabaseIdentity(user.id);
        if (!identity) return null;
        return { customerId: identity.customerId, subject: user.id, email: identity.email };
      } catch {
        return { denied: 'UNAVAILABLE' };
      }
    }
  };
}
