import assert from 'node:assert/strict';
import { createApi } from '../apps/api/dist/server.js';
import { localDatabaseUrl } from '../packages/database/dist/index.js';

const app = createApi({ databaseUrl: localDatabaseUrl() });
try {
  const baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });
  for (const [path, status] of [['/health', 200], ['/ready', 200], ['/admin/status', 401]]) {
    const response = await fetch(new URL(path, baseUrl));
    assert.equal(response.status, status);
    const body = await response.text();
    assert.doesNotMatch(body, /password|apiKey|supplierCostVnd|postgresql:/);
    console.log(JSON.stringify({ check: path, status: 'pass', httpStatus: status }));
  }
} finally {
  await app.close();
}
