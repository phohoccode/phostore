import {
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { z } from 'zod';
import { API_V2_CONFIG, type ApiV2Config } from '../config/config.js';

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
    for (;;) {
      signal.throwIfAborted();
      const result = await reader.read();
      if (result.done) break;
      bytes += result.value.byteLength;
      if (bytes > 65536) throw new ServiceUnavailableException();
      chunks.push(result.value);
    }
    signal.throwIfAborted();
    const parsed = z
      .object({ id: z.string().uuid() })
      .safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    if (!parsed.success) throw new ServiceUnavailableException();
    return parsed.data.id;
  } finally {
    signal.removeEventListener('abort', abort);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

/** Shared remote verifier; never creates identities or sessions, or trusts JWT role claims. */
@Injectable()
export class SupabaseUserVerifier {
  private active = 0;
  constructor(@Inject(API_V2_CONFIG) private readonly config: ApiV2Config) {}
  async verify(authorization: string | undefined): Promise<string> {
    if (!authorization || !/^Bearer [A-Za-z0-9._~-]{20,8192}$/.test(authorization))
      throw new UnauthorizedException();
    if (
      !this.config.API_V2_SUPABASE_URL ||
      !this.config.API_V2_SUPABASE_ANON_KEY ||
      this.active >= this.config.API_V2_DB_POOL_MAX * 2
    )
      throw new ServiceUnavailableException();
    this.active++;
    try {
      const signal = AbortSignal.timeout(3000);
      const response = await fetch(new URL('/auth/v1/user', this.config.API_V2_SUPABASE_URL), {
        method: 'GET',
        redirect: 'error',
        signal,
        headers: { authorization, apikey: this.config.API_V2_SUPABASE_ANON_KEY },
      });
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 401 || response.status === 403) throw new UnauthorizedException();
        throw new ServiceUnavailableException();
      }
      return await boundedUser(response, signal);
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw new ServiceUnavailableException();
    } finally {
      this.active--;
    }
  }
}
