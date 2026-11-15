// Configuration-only audit: no container starts, network calls or real .env reads.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Buffer } from 'node:buffer';
import { parseEnv } from '../../packages/config/dist/index.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const scratch = await mkdtemp(join(tmpdir(), 'sumistore-env-audit-'));
const hostEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) =>
    /^(path|systemroot|windir|temp|tmp|userprofile|home|appdata|localappdata|docker_host|docker_context|docker_config|programfiles|comspec)$/i.test(
      key,
    ),
  ),
);
const template = await readFile(resolve(root, '.env.production.example'), 'utf8');
const values = Object.fromEntries(
  template
    .split(/\r?\n/)
    .filter((line) => /^[A-Z][A-Z0-9_]*=/.test(line))
    .map((line) => {
      const index = line.indexOf('=');
      return [line.slice(0, index), line.slice(index + 1)];
    }),
);
Object.assign(values, {
  SUMISTORE_RELEASE: 'isolated-env-audit',
  SUMISTORE_API_PORT_HOST: '13401',
  SUMISTORE_ADMIN_PORT_HOST: '13400',
  DATABASE_URL:
    'postgresql://fixture:fixture@db.fixture.invalid:5432/fixture?sslmode=verify-full&sslrootcert=%2Frun%2Fsecrets%2Fsupabase-root.crt',
  SUPABASE_URL: 'https://fixture.supabase.co',
  NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'fixture-key',
  ADMIN_ALLOWED_ORIGINS: 'https://admin.example.invalid',
  ADMIN_SESSION_ENCRYPTION_KEY_BASE64: Buffer.alloc(32, 1).toString('base64'),
  CUSTOMER_WEB_BASE_URL: 'https://shop.example.invalid',
  SUMISTORE_PARTNER_API_KEY: 'fixture-supplier',
  PAYOS_WEBHOOK_URL: 'https://api.example.invalid/webhooks/payos',
  SUPABASE_CA_HOST_FILE: join(scratch, 'ca.crt'),
});
const overrides = {
  SUPPLIER_DATA_MAX_AGE_SECONDS: '700',
  MIN_GROSS_MARGIN_BPS: '1500',
  COST_INCREASE_HALT_BPS: '800',
  SUMISTORE_REQUEST_TIMEOUT_MS: '9000',
  SUMISTORE_MAX_RETRIES: '1',
  SUMISTORE_MIN_INTERVAL_MS: '750',
  LIVE_READ_ONLY_CONSENT: 'true',
  STORE_DISPLAY_NAME: 'Fixture Store',
  STORE_SUPPORT_TEXT: 'Fixture support',
  STORE_TERMS_TEXT: 'Fixture terms',
  PAYOS_REQUEST_TIMEOUT_MS: '8000',
  PAYOS_MAX_RETRIES: '1',
  PAYMENT_LINK_TTL_SECONDS: '1200',
  CATALOG_SYNC_INTERVAL_SECONDS: '600',
  CATALOG_SYNC_BATCH_SIZE: '50',
  CATALOG_SYNC_MAX_PAGES: '25',
  CATALOG_SYNC_TIMEOUT_MS: '90000',
  CATALOG_MAX_MISSING_BPS: '1000',
  SUPPLIER_LOW_BALANCE_THRESHOLD_VND: '200000',
  LOG_LEVEL: 'debug',
  CUSTOMER_LINK_TTL_SECONDS: '600',
  BOT_RATE_LIMIT_PER_MINUTE: '20',
  BOT_CATALOG_PAGE_SIZE: '9',
  BOT_LOW_STOCK_THRESHOLD: '7',
  BOT_TEST_MODE: 'true',
  BOT_TEST_USER_IDS: '12345',
  BOT_CALLBACK_SECRET: 'fixture-callback-at-least-32-characters',
  TELEGRAM_BOT_TOKEN: '12345:fixture',
  BOT_POLLING_ENABLED: 'true',
  TELEGRAM_WEBHOOK_SECRET: 'fixture-webhook',
  SUPABASE_SECRET_KEY: 'fixture-secret-key',
  READY_TIMEOUT_MS: '9000',
  WORKER_LEASE_SECONDS: '45',
  WORKER_HEARTBEAT_SECONDS: '10',
};
let assertions = 0;
const equal = (actual, expected) => {
  assert.deepEqual(actual, expected);
  assertions++;
};
async function render(input) {
  const envFile = join(scratch, 'fixture.env');
  await writeFile(
    envFile,
    Object.entries(input)
      .map(([key, value]) => `${key}=${value}`)
      .join('\n'),
  );
  const result = spawnSync(
    'docker',
    [
      'compose',
      '--env-file',
      envFile,
      '-f',
      'compose.production.yml',
      '-f',
      'deploy/compose.supabase-ca.yml',
      '--profile',
      'bot',
      'config',
      '--format',
      'json',
    ],
    {
      cwd: root,
      env: hostEnv,
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
    },
  );
  assert.equal(result.status, 0, 'fixture Compose rendering failed');
  assertions++;
  return JSON.parse(result.stdout).services;
}
try {
  const source = await readFile(resolve(root, 'compose.production.yml'), 'utf8');
  const interpolated = [
    ...new Set([...source.matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)].map((match) => match[1])),
  ];
  equal(
    interpolated.filter((key) => !Object.hasOwn(values, key)),
    [],
  );
  for (const input of [values, { ...values, ...overrides }]) {
    const services = await render(input);
    for (const service of ['api', 'bot', 'worker', 'admin']) {
      const env = services[service].environment;
      equal(env.ENV_FILE, '/dev/null');
      equal(env.DATABASE_URL, input.DATABASE_URL);
      equal(env.NODE_ENV, 'production');
      equal(
        services[service].volumes.some(
          (mount) => mount.target === '/run/secrets/supabase-root.crt' && mount.read_only === true,
        ),
        true,
      );
      if (service !== 'admin') {
        parseEnv(env);
        assertions++;
      }
    }
    for (const [key, value] of Object.entries(overrides)) {
      const consumers = Object.values(services).filter((service) =>
        Object.hasOwn(service.environment, key),
      );
      assert.ok(consumers.length, `No Compose consumer for ${key}`);
      assertions++;
      for (const service of consumers) equal(service.environment[key], input[key] ?? value);
    }
    for (const service of ['api', 'bot', 'worker'])
      for (const key of [
        'SUPPLIER_DATA_MAX_AGE_SECONDS',
        'MIN_GROSS_MARGIN_BPS',
        'COST_INCREASE_HALT_BPS',
        'LIVE_READ_ONLY_CONSENT',
        'SUMISTORE_PARTNER_API_KEY',
      ])
        equal(services[service].environment[key], input[key]);
    equal(services.admin.environment.ADMIN_SESSION_SECURE_COOKIE, 'true');
  }
  const conflicted = await render({
    ...values,
    ...overrides,
    TELEGRAM_WEBHOOK_URL: 'https://api.example.invalid/webhooks/telegram',
  });
  assert.throws(
    () => parseEnv(conflicted.bot.environment),
    /polling mode and no configured webhook/,
  );
  assertions++;
  console.log(
    JSON.stringify({
      status: 'PASS',
      composeRenders: 3,
      assertions,
      templateVariables: interpolated.length,
      containersStarted: 0,
      providerCalls: 0,
    }),
  );
} finally {
  await rm(scratch, { recursive: true, force: true });
}
