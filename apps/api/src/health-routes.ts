import type { FastifyInstance } from 'fastify';
import { boundedCheck } from './server-shared.js';
export function registerHealthRoutes(
  app: FastifyInstance,
  databaseCheck: (() => Promise<void>) | undefined,
  timeoutMs: number,
) {
  app.get('/health', async (request) => ({
    status: 'ok',
    service: 'api',
    requestId: request.id,
    timestamp: new Date().toISOString(),
  }));
  app.get('/ready', async (request, reply) => {
    if (!databaseCheck) {
      return reply
        .code(503)
        .send({ status: 'not_ready', database: 'not_configured', requestId: request.id });
    }
    try {
      await boundedCheck(databaseCheck, timeoutMs);
      return { status: 'ready', database: 'available', requestId: request.id };
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
          ? error.code
          : undefined;
      const message = error instanceof Error ? error.message : '';
      const reason =
        code ||
        (['DB_SCHEMA_NOT_READY', 'SELF_SIGNED_CERT_IN_CHAIN', 'ECONNREFUSED', 'ETIMEDOUT'].includes(
          message,
        )
          ? message
          : 'unavailable');
      request.log.warn({ reason }, 'API readiness check failed');
      return reply
        .code(503)
        .send({ status: 'not_ready', database: 'unavailable', requestId: request.id });
    }
  });
}
