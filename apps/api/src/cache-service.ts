import { createHash } from 'node:crypto';
import { createClient } from 'redis';

type Client = ReturnType<typeof createClient>;
type Logger = {
  warn(fields: Record<string, string>, message: string): void;
  info?(fields: Record<string, string | number>, message: string): void;
};
type Options = {
  enabled: boolean;
  url?: string | undefined;
  environment: 'development' | 'test' | 'production';
  context?: string | undefined;
  logger?: Logger | undefined;
  timeoutMs?: number;
};
type Decoder<T> = { safeParse(input: unknown): { success: true; data: T } | { success: false } };

const MAX_VALUE_BYTES = 256 * 1024;
const BACKOFF_MS = 5_000;

export class CacheService {
  private client?: Client | undefined;
  private retryAt = 0;
  private closed = false;
  private readonly pending = new Map<string, Promise<unknown>>();
  private readonly counters = { hit: 0, miss: 0, error: 0, bypass: 0, coalesced: 0 };
  private readonly timeoutMs: number;

  constructor(private readonly options: Options) {
    this.timeoutMs = options.timeoutMs ?? 40;
  }

  metrics() {
    return { ...this.counters };
  }

  ready(): boolean {
    if (this.closed || !this.options.enabled) return false;
    if (this.client?.isReady) return true;
    if (this.client || Date.now() < this.retryAt) return false;
    try {
      const url = new URL(this.options.url ?? '');
      if (!['redis:', 'rediss:'].includes(url.protocol)) throw new Error();
      const client = createClient({
        url: url.href,
        disableOfflineQueue: true,
        commandsQueueMaxLength: 64,
        socket: { connectTimeout: 250, reconnectStrategy: false },
      });
      this.client = client;
      client.on('error', () => this.disconnect(client, 'connection'));
      void this.deadline(client.connect(), 250).catch(() => this.disconnect(client, 'connect'));
    } catch {
      this.failure('configuration');
    }
    return false;
  }

  private failure(operation: string) {
    this.counters.error++;
    this.retryAt = Date.now() + BACKOFF_MS;
    this.options.logger?.warn(
      { event: 'redis.cache.unavailable', operation },
      'redis cache bypass',
    );
  }

  private disconnect(client: Client, operation?: string) {
    if (this.client !== client) return;
    this.client = undefined;
    if (operation) this.failure(operation);
    if (client.isOpen) void client.disconnect().catch(() => undefined);
  }

  private async deadline<T>(promise: Promise<T>, ms = this.timeoutMs): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error('CACHE_TIMEOUT')), ms);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  async getOrLoad<T>(
    scope: string,
    components: readonly (string | number)[],
    ttl: number,
    decoder: Decoder<T>,
    load: () => Promise<T>,
    cacheable: (data: T) => boolean = () => true,
  ): Promise<T> {
    const client = this.client;
    if (!client?.isReady || !Number.isInteger(ttl) || ttl < 1 || ttl > 900) {
      this.counters.bypass++;
      return load();
    }
    const digest = createHash('sha256')
      .update(JSON.stringify([this.options.context, ...components]))
      .digest('hex');
    const key = ['phostore', 'v1', this.options.environment, scope, 's1', digest].join(':');
    const inFlight = this.pending.get(key);
    if (inFlight) {
      this.counters.coalesced++;
      return inFlight as Promise<T>;
    }
    if (this.pending.size >= 64) {
      this.counters.bypass++;
      return load();
    }
    const result = this.readThrough(client, key, ttl, decoder, load, cacheable);
    this.pending.set(key, result);
    try {
      return await result;
    } finally {
      this.pending.delete(key);
      if (
        (this.counters.hit + this.counters.miss) % 256 === 0 &&
        this.counters.hit + this.counters.miss > 0
      )
        this.options.logger?.info?.(
          { event: 'redis.cache.metrics', ...this.counters },
          'redis cache metrics',
        );
    }
  }

  private async readThrough<T>(
    client: Client,
    key: string,
    ttl: number,
    decoder: Decoder<T>,
    load: () => Promise<T>,
    cacheable: (data: T) => boolean,
  ): Promise<T> {
    let raw: string | null = null;
    try {
      raw = await this.deadline(client.get(key));
    } catch {
      this.disconnect(client, 'get');
      return load();
    }
    if (raw !== null) {
      try {
        if (Buffer.byteLength(raw) > MAX_VALUE_BYTES) throw new Error();
        const parsed = decoder.safeParse(JSON.parse(raw) as unknown);
        if (!parsed.success) throw new Error();
        this.counters.hit++;
        return parsed.data;
      } catch {
        this.counters.error++;
      }
    }
    this.counters.miss++;
    const started = Date.now();
    const data = await load();
    try {
      // Slow loads must not extend the freshness window.
      const ttlMs = ttl * 1000 - (Date.now() - started);
      if (
        ttlMs > 0 &&
        this.client === client &&
        cacheable(data) &&
        decoder.safeParse(data).success
      ) {
        const serialized = JSON.stringify(data);
        if (Buffer.byteLength(serialized) <= MAX_VALUE_BYTES) {
          await this.deadline(client.set(key, serialized, { PX: ttlMs }));
        }
      }
    } catch {
      this.disconnect(client, 'set');
    }
    return data;
  }

  close(): void {
    this.closed = true;
    if (this.client) this.disconnect(this.client);
  }
}
