import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { API_V2_CONFIG, type ApiV2Config } from '../config/config.js';
import type { ReadExecutor } from '../database/database.service.js';
import { SupabaseUserVerifier } from './supabase-user.service.js';

export async function requireMembership(reader: ReadExecutor, subject: string) {
  const result = await reader.query<{ role: 'ADMIN' | 'OWNER' }>(
    `SELECT role FROM admin_users WHERE auth_subject=$1 AND active=true AND role IN ('OWNER','ADMIN')`,
    [subject],
  );
  if (!result.rows[0]) throw new ForbiddenException();
  return result.rows[0].role;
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
  constructor(
    @Inject(API_V2_CONFIG) private readonly config: ApiV2Config,
    @Inject(SupabaseUserVerifier) private readonly verifier: SupabaseUserVerifier,
    @Inject(AdminRequestIdentity) private readonly identity: AdminRequestIdentity,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const subject = await this.verifier.verify(request.headers.authorization);
    const allowed = this.config.API_V2_ADMIN_SUBJECT_ALLOWLIST;
    if (allowed.length && !allowed.includes(subject)) throw new ForbiddenException();
    this.identity.remember(request, subject);
    return true;
  }
}
