import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import pino from 'pino';
import { adminReadDiagnostic, registerAdminReadRoutes } from './admin-read-routes.js';
import { AdminReadRepository } from './admin-read-model.js';

test('admin read failures retain SQLSTATE and request correlation without SQL, DSN or payload', async () => {
  const records: string[] = [];
  const app = Fastify({
    loggerInstance: pino(
      { level: 'error' },
      {
        write: (chunk) => {
          records.push(chunk);
        },
      },
    ),
  });
  const pool = {
    query: async () => {
      throw Object.assign(new Error('PRIVATE_SQL_AND_SECRET'), {
        code: '42703',
        detail: 'PRIVATE_DIGITAL_PRODUCT',
      });
    },
  };
  const repository = new AdminReadRepository(
    pool as unknown as ConstructorParameters<typeof AdminReadRepository>[0],
  );
  registerAdminReadRoutes(app as unknown as FastifyInstance, { repository });
  try {
    for (const url of ['/orders', '/overview']) {
      const response = await app.inject({ url });
      assert.equal(response.statusCode, 503);
      assert.equal(response.json().error.code, 'ADMIN_READ_FAILED');
      assert.doesNotMatch(response.body, /42703|PRIVATE/);
    }
    assert.deepEqual(adminReadDiagnostic({ code: '42703', detail: 'PRIVATE_DIGITAL_PRODUCT' }), {
      sqlState: '42703',
    });
    assert.deepEqual(adminReadDiagnostic({ code: 'PRIVATE_SQL_AND_SECRET' }), {});
    const logs = records.join('');
    assert.match(logs, /"sqlState":"42703"/);
    assert.match(logs, /"event":"admin.read.failed"/);
    assert.doesNotMatch(logs, /PRIVATE_SQL_AND_SECRET|PRIVATE_DIGITAL_PRODUCT/);
    assert.equal(records.filter((line) => line.includes('admin.read.failed')).length, 2);
  } finally {
    await app.close();
  }
});
