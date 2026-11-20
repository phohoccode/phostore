import {
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { SupabaseUserVerifier } from './supabase-user.service.js';

@Injectable()
export class CustomerRequestIdentity {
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

/** The service resolves the verified subject to its DB identity inside the read snapshot. */
@Injectable()
export class CustomerAuthGuard implements CanActivate {
  constructor(
    @Inject(SupabaseUserVerifier) private readonly verifier: SupabaseUserVerifier,
    @Inject(CustomerRequestIdentity) private readonly identity: CustomerRequestIdentity,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const subject = await this.verifier.verify(request.headers.authorization);
    this.identity.remember(request, subject);
    return true;
  }
}
