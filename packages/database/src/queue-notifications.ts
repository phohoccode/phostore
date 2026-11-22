import type { Pool, PoolClient } from 'pg';
import { createClient } from 'redis';

export const WORKER_JOB_POSTGRES_CHANNEL = 'phostore_worker_jobs';
export const WORKER_JOB_REDIS_CHANNEL = 'phostore:v1:worker-jobs';
const WORKER_JOB_REDIS_COALESCE_KEY = 'phostore:v1:worker-jobs:coalesce';

type RedisClient = ReturnType<typeof createClient>;
type Logger = {
  info?: (fields: Record<string, unknown>) => void;
  warn?: (fields: Record<string, unknown>) => void;
};

export type QueueNotificationMetrics = {
  publishSuccess: number;
  publishFailure: number;
  received: number;
  coalesced: number;
};

function log(logger: Logger | undefined, level: 'info' | 'warn', fields: Record<string, unknown>) {
  logger?.[level]?.(fields);
}

async function startRedis(client: RedisClient, timeoutMs = 750): Promise<void> {
  const connecting = client.connect().catch(() => undefined);
  await Promise.race([
    connecting,
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      timer.unref?.();
    }),
  ]);
}

/** Bridges commit-delivered PostgreSQL notifications to best-effort Redis wake-ups. */
export function createWorkerJobNotificationRelay(options: {
  pool: Pool;
  redisUrl?: string;
  service: string;
  enabled?: boolean;
  logger?: Logger;
}) {
  let pgClient: PoolClient | undefined;
  let publisher: RedisClient | undefined;
  let stopped = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let metricsTimer: ReturnType<typeof setInterval> | undefined;
  const metrics: QueueNotificationMetrics = {
    publishSuccess: 0,
    publishFailure: 0,
    received: 0,
    coalesced: 0,
  };

  const emitMetrics = () => {
    if (metrics.received || metrics.publishSuccess || metrics.publishFailure || metrics.coalesced)
      log(options.logger, 'info', {
        service: options.service,
        event: 'queue.notification.metrics',
        ...metrics,
      });
    metrics.received = 0;
    metrics.publishSuccess = 0;
    metrics.publishFailure = 0;
  };

  async function publish() {
    if (!publisher?.isReady) {
      metrics.publishFailure += 1;
      log(options.logger, 'warn', {
        service: options.service,
        event: 'queue.notification.publish_failure',
        code: 'REDIS_UNAVAILABLE',
      });
      return;
    }
    try {
      const acquired = await publisher.set(WORKER_JOB_REDIS_COALESCE_KEY, '1', {
        NX: true,
        PX: 50,
      });
      if (acquired !== 'OK') {
        metrics.coalesced += 1;
        return;
      }
      await publisher.publish(WORKER_JOB_REDIS_CHANNEL, 'wake');
      metrics.publishSuccess += 1;
    } catch {
      metrics.publishFailure += 1;
      await publisher.del(WORKER_JOB_REDIS_COALESCE_KEY).catch(() => undefined);
      log(options.logger, 'warn', {
        service: options.service,
        event: 'queue.notification.publish_failure',
        code: 'REDIS_PUBLISH_FAILED',
      });
    }
  }

  async function connectPublisher() {
    if (stopped || !options.redisUrl || publisher?.isOpen) return;
    try {
      const client = createClient({
        url: options.redisUrl,
        disableOfflineQueue: true,
        socket: {
          reconnectStrategy: (retries) => Math.min(5000, 250 * Math.max(1, retries)),
        },
      });
      publisher = client;
      client.on('error', () => {
        log(options.logger, 'warn', {
          service: options.service,
          event: 'queue.notification.redis_error',
        });
      });
      await startRedis(client);
    } catch {
      publisher = undefined;
      log(options.logger, 'warn', {
        service: options.service,
        event: 'queue.notification.redis_connect_failure',
      });
    }
  }

  function schedulePgReconnect() {
    if (stopped || reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = undefined;
      void connectPg();
    }, 1000);
    reconnectTimer.unref?.();
  }

  async function connectPg(): Promise<void> {
    if (stopped || pgClient) return;
    try {
      const client = await options.pool.connect();
      pgClient = client;
      client.on('notification', (message) => {
        if (message.channel !== WORKER_JOB_POSTGRES_CHANNEL || stopped) return;
        metrics.received += 1;
        void publish();
      });
      client.on('error', () => {
        if (pgClient !== client) return;
        pgClient = undefined;
        client.release(true);
        schedulePgReconnect();
      });
      await client.query(`LISTEN ${WORKER_JOB_POSTGRES_CHANNEL}`);
    } catch {
      pgClient?.release(true);
      pgClient = undefined;
      schedulePgReconnect();
      log(options.logger, 'warn', {
        service: options.service,
        event: 'queue.notification.postgres_listen_failure',
      });
    }
  }

  return {
    metrics: () => ({ ...metrics }),
    async start() {
      if (stopped || options.enabled === false || !options.redisUrl) return;
      await connectPublisher();
      await connectPg();
      metricsTimer = setInterval(emitMetrics, 60_000);
      metricsTimer.unref?.();
    },
    async stop() {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (metricsTimer) clearInterval(metricsTimer);
      pgClient?.release(true);
      pgClient = undefined;
      if (publisher?.isOpen) await publisher.quit().catch(() => publisher?.disconnect());
      publisher = undefined;
    },
  };
}

/** Dedicated Redis subscriber with coalesced wake-up callbacks for workers. */
export function createWorkerJobSubscriber(options: {
  redisUrl?: string;
  enabled?: boolean;
  service: string;
  onWake: () => void;
  logger?: Logger;
}) {
  let client: RedisClient | undefined;
  let stopped = false;
  let subscribed = false;
  const onMessage = () => options.onWake();

  async function subscribe() {
    if (!client?.isReady || subscribed || stopped) return;
    try {
      await client.subscribe(WORKER_JOB_REDIS_CHANNEL, onMessage);
      subscribed = true;
    } catch {
      log(options.logger, 'warn', {
        service: options.service,
        event: 'queue.notification.subscribe_failure',
      });
    }
  }

  return {
    async start() {
      if (stopped || options.enabled === false || !options.redisUrl) return;
      const subscriber = createClient({
        url: options.redisUrl,
        disableOfflineQueue: true,
        socket: {
          reconnectStrategy: (retries) => Math.min(5000, 250 * Math.max(1, retries)),
        },
      });
      client = subscriber;
      subscriber.on('error', () =>
        log(options.logger, 'warn', {
          service: options.service,
          event: 'queue.notification.subscriber_error',
        }),
      );
      subscriber.on('reconnecting', () => {
        subscribed = false;
        log(options.logger, 'info', {
          service: options.service,
          event: 'queue.notification.reconnecting',
        });
      });
      subscriber.on('ready', () => void subscribe());
      try {
        await startRedis(subscriber);
        await subscribe();
      } catch {
        log(options.logger, 'warn', {
          service: options.service,
          event: 'queue.notification.redis_unavailable',
        });
      }
    },
    async stop() {
      stopped = true;
      if (!client) return;
      if (client.isOpen) await client.quit().catch(() => client?.disconnect());
      client = undefined;
    },
  };
}
