import { Transform } from 'node:stream';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { PayloadTooLargeException } from '@nestjs/common';

export const paymentWebhookPath = '/api/v2/payment/webhooks/payos';
export const paymentWritePath =
  /^\/api\/v2\/(?:customer\/checkout\/intents\/[0-9a-f-]{36}\/payment|admin\/payments\/[0-9a-f-]{36}\/reconcile)$/i;
const rawBodies = new WeakMap<FastifyRequest, Buffer>();
export const paymentRawBody = (request: FastifyRequest) => rawBodies.get(request);

/** Bounded capture before JSON parsing; no reserialization is used as signed evidence. */
export function registerPaymentRawBody(server: FastifyInstance) {
  server.addHook('preParsing', async (request, _reply, payload) => {
    if (request.method !== 'POST' || request.url.split('?')[0] !== paymentWebhookPath)
      return payload;
    const chunks: Buffer[] = [];
    let size = 0;
    const capture = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        size += chunk.length;
        if (size > 65536) return done(new PayloadTooLargeException());
        chunks.push(Buffer.from(chunk));
        done(null, chunk);
      },
      flush(done) {
        rawBodies.set(request, Buffer.concat(chunks));
        done();
      },
    });
    payload.once('error', (error) => capture.destroy(error));
    payload.pipe(capture);
    return capture;
  });
}
