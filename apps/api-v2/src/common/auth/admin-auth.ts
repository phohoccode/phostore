import {
  ForbiddenException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { API_V2_CONFIG, type ApiV2Config } from '../config/config.js';
import type { ReadExecutor } from '../database/database.service.js';

export async function requireMembership(reader: ReadExecutor, subject: string) {
  const result = await reader.query(
    `SELECT role FROM admin_users WHERE auth_subject=$1 AND active=true AND role IN ('OWNER','ADMIN')`,
    [subject],
  );
  if (!result.rows[0]) throw new ForbiddenException();
}

async function boundedUser(response: Response, signal: AbortSignal): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) throw new ServiceUnavailableException();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  const abort = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener('abort', abort, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const result = await reader.read();
      if (result.done) break;
      bytes += result.value.byteLength;
      if (bytes > 65536) throw new ServiceUnavailableException();
      chunks.push(result.value);
    }
    signal.throwIfAborted();
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const parsed = z.object({ id: z.string().uuid() }).safeParse(data);
    if (!parsed.success) throw new ServiceUnavailableException();
    return parsed.data.id;
  } finally {
    signal.removeEventListener('abort', abort);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

@Injectable()
export class AdminRequestIdentity {
  private readonly subjects = new WeakMap<FastifyRequest, string>();
  remember(request: FastifyRequest, subject: string) {
    this.subjects.set(request, subject);
  }
  subject(request: FastifyRequest): string {
    const subject = this.subjects.get(request);
    if (!subject) throw new UnauthorizedException();
    return subject;
  }
}

/** Remote bearer verification; services check membership in their data transaction. */
@Injectable()
export class AdminAuthGuard implements CanActivate {
  private active = 0;
  constructor(
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const authorization = request.headers.authorization;
    if (!authorization || !/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(authorization))
      throw new UnauthorizedException();
    if (!this.config.API_V2_SUPABASE_URL || !this.config.API_V2_SUPABASE_ANON_KEY)
      throw new ServiceUnavailableException();
    if (this.active >= this.config.API_V2_DB_POOL_MAX * 2) throw new ServiceUnavailableException();
    this.active++;
    try {
      const signal = AbortSignal.timeout(3000);
      const response = await fetch(new URL('/auth/v1/user', this.config.API_V2_SUPABASE_URL), {
        method: 'GET',
        redirect: 'error',
        signal,
        headers: { authorization, apikey: this.config.API_V2_SUPABASE_ANON_KEY },
      });
      if (response.status === 401 || response.status === 403) {
        await response.body?.cancel();
        throw new UnauthorizedException();
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new ServiceUnavailableException();
      }
      const subject = await boundedUser(response, signal);
      const allowed = this.config.API_V2_ADMIN_SUBJECT_ALLOWLIST;
      if (allowed.length && !allowed.includes(subject)) throw new ForbiddenException();
      this.identity.remember(request, subject);
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException || error instanceof ForbiddenException)
        throw error;
      throw new ServiceUnavailableException();
    } finally {
      this.active--;
    }
  }
}
