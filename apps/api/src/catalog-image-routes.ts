import type { FastifyInstance } from 'fastify';
import { CatalogError, PRODUCT_IMAGE_MAX_BYTES } from '@sumistore/catalog';
import { catalogId as id, type CatalogApi } from './catalog-route-context.js';

export function registerCatalogImageRoutes(app: FastifyInstance, api: CatalogApi) {
  // Encapsulated binary parser: all other Admin routes keep their existing JSON/body limits.
  app.register(async (images) => {
    const windows = new Map<string, { at: number; count: number }>();
    images.addHook('onRequest', async (request, reply) => {
      const subject = request.adminIdentity!.subject;
      const now = Date.now();
      for (const [key, value] of windows) if (now - value.at >= 60_000) windows.delete(key);
      const current = windows.get(subject) ?? { at: now, count: 0 };
      if ((!windows.has(subject) && windows.size >= 2048) || current.count >= 12) {
        return reply
          .code(429)
          .header('retry-after', '60')
          .send({
            error: { code: 'PRODUCT_IMAGE_RATE_LIMITED' },
            requestId: request.id,
          });
      }
      current.count++;
      windows.set(subject, current);
    });
    images.addContentTypeParser(
      ['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'],
      { parseAs: 'buffer', bodyLimit: PRODUCT_IMAGE_MAX_BYTES },
      (_request, body, done) => done(null, body),
    );
    const version = (value: unknown) => {
      const match = typeof value === 'string' && /^"([1-9][0-9]{0,9})"$/.exec(value);
      if (!match || Number(match[1]) > 2147483646)
        throw new CatalogError('PRODUCT_IMAGE_VERSION_REQUIRED', 400);
      return Number(match[1]);
    };
    images.put(
      '/catalog/products/:id/website-image',
      { bodyLimit: PRODUCT_IMAGE_MAX_BYTES },
      async (request) => {
        const productId = id(request.params);
        const expected = version(request.headers['if-match']);
        if (!Buffer.isBuffer(request.body))
          throw new CatalogError('PRODUCT_IMAGE_INVALID_TYPE', 415);
        if (!api.images) throw new CatalogError('PRODUCT_IMAGE_STORAGE_UNCONFIGURED', 503);
        return {
          data: await api.images.replace(
            productId,
            expected,
            request.body,
            request.adminIdentity!.subject,
          ),
          requestId: request.id,
        };
      },
    );
    images.delete('/catalog/products/:id/website-image', async (request) => {
      const productId = id(request.params);
      const expected = version(request.headers['if-match']);
      if (request.body !== undefined) throw new CatalogError('PRODUCT_IMAGE_BODY_PROHIBITED', 400);
      if (!api.images) throw new CatalogError('PRODUCT_IMAGE_STORAGE_UNCONFIGURED', 503);
      return {
        data: await api.images.remove(productId, expected, request.adminIdentity!.subject),
        requestId: request.id,
      };
    });
    images.setErrorHandler(
      (error: Error & { statusCode?: number; code?: string }, request, reply) => {
        const status =
          error instanceof CatalogError
            ? error.httpStatus
            : error.statusCode === 413
              ? 413
              : error.statusCode === 415
                ? 415
                : 503;
        const code =
          error instanceof CatalogError
            ? error.code
            : status === 413
              ? 'PRODUCT_IMAGE_TOO_LARGE'
              : status === 415
                ? 'PRODUCT_IMAGE_INVALID_TYPE'
                : 'PRODUCT_IMAGE_UPDATE_FAILED';
        return reply.code(status).send({ error: { code }, requestId: request.id });
      },
    );
  });
}
