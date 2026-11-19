import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, cp, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { isolatedTestDatabase } from '../../packages/database/dist/index.js';
import { migrationPlan, applyMigrations, migrationDirectory } from '../../deploy/migrations.mjs';

test('runtime lock gate ignores vendor examples but rejects an installed version outside the lock', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'deploy-lock-'));
  try {
    const pkg = join(dir, 'api/node_modules/.pnpm/vendor@1.0.0/node_modules/vendor');
    await mkdir(join(pkg, 'benchmark'), { recursive: true });
    await writeFile(
      join(pkg, 'package.json'),
      JSON.stringify({ name: 'vendor', version: '1.0.0' }),
    );
    await writeFile(
      join(pkg, 'benchmark/package.json'),
      JSON.stringify({ name: 'benchmarks', version: '1.0.0' }),
    );
    const lock = join(dir, 'lock.yaml');
    await writeFile(lock, 'packages:\n  vendor@1.0.0:\n    resolution: {}\n');
    const run = () =>
      spawnSync(
        process.execPath,
        ['deploy/check-runtime-lock.mjs', '--root=' + dir, '--lock=' + lock],
        { encoding: 'utf8', windowsHide: true },
      );
    assert.equal(run().status, 0);
    await writeFile(
      join(pkg, 'package.json'),
      JSON.stringify({ name: 'vendor', version: '2.0.0' }),
    );
    const rejected = run();
    assert.notEqual(rejected.status, 0);
    assert.match(rejected.stderr, /RUNTIME_VERSION_NOT_IN_LOCK/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('managed migration plan never writes, checks history and serializes forward-only application', async () => {
  const db = await isolatedTestDatabase(),
    dir = await mkdtemp(join(tmpdir(), 'deploy-migrations-'));
  try {
    const before = (
      await db.pool.query(
        'SELECT version,checksum,applied_at FROM schema_migrations ORDER BY version',
      )
    ).rows;
    const plan = await migrationPlan(db.pool, db.schema);
    assert.equal(plan.pending.length, 0);
    assert.deepEqual(
      (
        await db.pool.query(
          'SELECT version,checksum,applied_at FROM schema_migrations ORDER BY version',
        )
      ).rows,
      before,
    );
    await db.pool.query(
      "UPDATE schema_migrations SET checksum='unexpected' WHERE version='0027_p17_refund_guards.sql'",
    );
    await assert.rejects(migrationPlan(db.pool, db.schema), /MIGRATION_CHECKSUM_CHANGED/);
    assert.equal(
      (
        await db.pool.query(
          "SELECT checksum FROM schema_migrations WHERE version='0027_p17_refund_guards.sql'",
        )
      ).rows[0].checksum,
      'unexpected',
    );
    const damaged = before.find((row) => row.version === '0027_p17_refund_guards.sql');
    await db.pool.query('UPDATE schema_migrations SET checksum=$1 WHERE version=$2', [
      damaged.checksum,
      damaged.version,
    ]);
    await cp(migrationDirectory, dir, { recursive: true });
    const probeVersion =
      String(Number(before.at(-1).version.slice(0, 4)) + 1).padStart(4, '0') + '_deploy_probe.sql';
    await writeFile(
      join(dir, probeVersion),
      'BEGIN; CREATE TABLE deploy_probe(id int PRIMARY KEY); COMMIT;',
    );
    const directory = new URL('file:///' + dir.replaceAll('\\', '/').replace(/^\//, '') + '/');
    assert.deepEqual((await migrationPlan(db.pool, db.schema, directory)).pending, [probeVersion]);
    const runs = await Promise.all([
      applyMigrations(db.pool, db.schema, directory),
      applyMigrations(db.pool, db.schema, directory),
    ]);
    assert.equal(
      runs.reduce((n, r) => n + r.applied.length, 0),
      1,
    );
    assert.equal(
      (await db.pool.query('SELECT count(*)::int AS n FROM schema_migrations')).rows[0].n,
      before.length + 1,
    );
    assert.deepEqual(
      (
        await db.pool.query(
          'SELECT version,checksum,applied_at FROM schema_migrations WHERE version<>$1 ORDER BY version',
          [probeVersion],
        )
      ).rows,
      before,
    );
    await assert.rejects(migrationPlan(db.pool, db.schema), /MIGRATION_HISTORY_AHEAD/);
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('production migration boundaries apply pending files in reviewed steps', async () => {
  const db = await isolatedTestDatabase(),
    dir = await mkdtemp(join(tmpdir(), 'deploy-migration-boundary-'));
  try {
    await cp(migrationDirectory, dir, { recursive: true });
    const first = '0066_step_one.sql';
    const second = '0067_step_two.sql';
    await writeFile(join(dir, first), 'BEGIN; CREATE TABLE migration_step_one(id int PRIMARY KEY); COMMIT;');
    await writeFile(join(dir, second), 'BEGIN; CREATE TABLE migration_step_two(id int PRIMARY KEY); COMMIT;');
    const directory = new URL('file:///' + dir.replaceAll('\\', '/').replace(/^\//, '') + '/');

    assert.deepEqual(
      (await migrationPlan(db.pool, db.schema, directory, { until: first })).pending,
      [first],
    );
    assert.deepEqual(
      (await applyMigrations(db.pool, db.schema, directory, { until: first })).applied,
      [first],
    );
    assert.deepEqual(
      (await migrationPlan(db.pool, db.schema, directory, { until: second })).pending,
      [second],
    );
    assert.deepEqual(
      (await applyMigrations(db.pool, db.schema, directory, { until: second })).applied,
      [second],
    );
    const tables = (
      await db.pool.query(
        "SELECT to_regclass('migration_step_one') IS NOT NULL AS one, to_regclass('migration_step_two') IS NOT NULL AS two",
      )
    ).rows[0];
    assert.deepEqual(tables, { one: true, two: true });
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('preflight is config-only by default; unsafe modes, wrong target and transaction pooler fail before network', () => {
  const secret = randomBytes(32).toString('base64');
  const env = {
    ...process.env,
    ENV_FILE: '',
    APP_ENV: 'production',
    NODE_ENV: 'production',
    DATABASE_URL:
      'postgresql://fixture:invalid@db.fixture.supabase.co:5432/postgres?sslmode=require',
    SUPABASE_URL: 'https://fixture.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'isolated-service-key',
    ADMIN_SESSION_ENCRYPTION_KEY_BASE64: secret,
    ADMIN_ALLOWED_ORIGINS: 'https://shop.example.invalid',
    PAYMENT_RUNTIME_MODE: 'disabled',
    PURCHASE_RUNTIME_MODE: 'disabled',
    BOT_POLLING_ENABLED: 'false',
    SALES_MAINTENANCE: 'true',
    LIVE_READ_ONLY_CONSENT: 'false',
    ADMIN_BOOTSTRAP_ENABLED: 'false',
    FULFILLMENT_ENCRYPTION_KEY_BASE64: '',
    FULFILLMENT_KEYRING_FILE: '',
    SUPABASE_SECRET_KEY: '',
    NEXT_PUBLIC_SUPABASE_URL: '',
  };
  const run = (file, args = [], overrides = {}) =>
    spawnSync(process.execPath, [file, ...args], {
      encoding: 'utf8',
      env: { ...env, ...overrides },
      windowsHide: true,
    });
  const ok = run('deploy/preflight.mjs');
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /NOT_RUN/);
  assert.ok(!(ok.stdout + ok.stderr).includes(secret));
  const secretOnly = run('deploy/preflight.mjs', [], {
    SUPABASE_SECRET_KEY: 'isolated-modern-server-key',
    SUPABASE_SERVICE_ROLE_KEY: '',
  });
  assert.equal(secretOnly.status, 0, secretOnly.stdout + secretOnly.stderr);
  assert.ok(!(secretOnly.stdout + secretOnly.stderr).includes('isolated-modern-server-key'));
  const missingServerKey = run('deploy/preflight.mjs', [], {
    SUPABASE_SECRET_KEY: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
  });
  assert.notEqual(missingServerKey.status, 0);
  assert.match(missingServerKey.stdout, /SUPABASE_SECRET_KEY_OR_SUPABASE_SERVICE_ROLE_KEY/);
  assert.notEqual(run('deploy/preflight.mjs', [], { PURCHASE_RUNTIME_MODE: 'live' }).status, 0);
  assert.match(
    run('deploy/preflight.mjs', [
      '--network',
      '--expected-host=wrong',
      '--expected-database=postgres',
    ]).stderr,
    /PREFLIGHT_TARGET_MISMATCH/,
  );
  assert.match(
    run('deploy/migrate.mjs', [
      '--apply',
      '--expected-host=wrong',
      '--expected-database=postgres',
      '--backup-confirmed',
    ]).stderr,
    /MIGRATION_TARGET_MISMATCH/,
  );
  assert.match(
    run('deploy/migrate.mjs', [
      '--apply',
      '--expected-host=db.fixture.supabase.co',
      '--expected-database=postgres',
    ]).stderr,
    /MIGRATION_BACKUP_CONFIRMATION_REQUIRED/,
  );
  assert.notEqual(
    run('deploy/preflight.mjs', [], { DATABASE_URL: env.DATABASE_URL.replace(':5432', ':6543') })
      .status,
    0,
  );
  assert.notEqual(
    run('deploy/preflight.mjs', [], {
      DATABASE_URL: env.DATABASE_URL.replace('db.fixture.supabase.co', 'localhost'),
    }).status,
    0,
  );
  assert.notEqual(run('deploy/migrate.mjs', ['--seed']).status, 0);
});

test('production Compose publishes API/Admin only on loopback with immutable targets and bounded logs/resources', async (t) => {
  const fixtureDir = await mkdtemp(join(tmpdir(), 'compose-env-contract-'));
  t.after(() => rm(fixtureDir, { recursive: true, force: true }));
  const fixturePath = join(fixtureDir, 'synthetic.env');
  const publicWebsite = {
    NEXT_PUBLIC_SITE_OWNER_NAME: 'Synthetic Owner',
    NEXT_PUBLIC_SITE_TAX_ID: 'synthetic-tax-id',
    NEXT_PUBLIC_SITE_CONTACT_ADDRESS: 'Synthetic Address',
    NEXT_PUBLIC_SITE_CONTACT_EMAIL: 'contact@example.invalid',
    NEXT_PUBLIC_SITE_CONTACT_PHONE: 'synthetic-phone',
    NEXT_PUBLIC_BCT_VERIFIED: 'false',
    NEXT_PUBLIC_BCT_URL: 'https://online.gov.vn/synthetic-test',
  };
  const fixture = {
    SUMISTORE_RELEASE: 'deploy-local-20261108',
    DATABASE_URL:
      'postgresql://fixture:invalid@db.fixture.supabase.co:5432/postgres?sslmode=require',
    SUPABASE_URL: 'https://fixture.supabase.co',
    SUPABASE_ANON_KEY: 'synthetic-public-key',
    SUPABASE_SECRET_KEY: 'synthetic-server-key',
    SUPABASE_SERVICE_ROLE_KEY: '',
    ADMIN_ALLOWED_ORIGINS: 'https://shop.example.invalid',
    ADMIN_SESSION_ENCRYPTION_KEY_BASE64: randomBytes(32).toString('base64'),
    CUSTOMER_SESSION_ENCRYPTION_KEY_BASE64: randomBytes(32).toString('base64'),
    CUSTOMER_BOT_LINK_CONFIRM_SECRET: 'synthetic-internal-link-secret',
    FULFILLMENT_ENCRYPTION_KEY_BASE64: randomBytes(32).toString('base64'),
    FULFILLMENT_ENCRYPTION_KEY_VERSION: 'fixture_v2',
    FULFILLMENT_KEYRING_FILE: '',
    FULFILLMENT_KEYRING_HOST_FILE: join(fixtureDir, 'keys.json'),
    NEXT_PUBLIC_TELEGRAM_BOT_USERNAME: 'synthetic_test_bot',
    ...publicWebsite,
  };
  await writeFile(
    fixturePath,
    Object.entries(fixture)
      .map(([name, value]) => `${name}=${value}`)
      .join('\n'),
  );
  const r = spawnSync(
    'docker',
    [
      'compose',
      '--env-file',
      fixturePath,
      '-f',
      'compose.production.yml',
      '--profile',
      'bot',
      'config',
      '--format',
      'json',
    ],
    {
      encoding: 'utf8',
      windowsHide: true,
      env: {
        ...process.env,
        ...fixture,
        SUMISTORE_API_PORT_HOST: '3301',
        SUMISTORE_ADMIN_PORT_HOST: '3300',
        CUSTOMER_WEB_BASE_URL: 'https://shop.example.invalid',
        BOT_POLLING_ENABLED: 'false',
        PURCHASE_RUNTIME_MODE: 'disabled',
        PAYMENT_RUNTIME_MODE: 'disabled',
        LIVE_READ_ONLY_CONSENT: 'false',
      },
    },
  );
  assert.equal(r.status, 0, r.stderr);
  const c = JSON.parse(r.stdout);
  assert.ok(!c.services.postgres && !c.services.db);
  for (const service of ['api', 'admin', 'bot', 'worker']) {
    const s = c.services[service];
    assert.equal(s.build.target, service);
    assert.ok(s.image.endsWith(':deploy-local-20261108'));
    if (['api', 'admin'].includes(service))
      assert.ok(s.ports.length > 0 && s.ports.every((port) => port.host_ip === '127.0.0.1'));
    else assert.ok(!s.ports);
    assert.equal(s.init, true);
    assert.equal(s.logging.options['max-file'], '3');
    assert.ok(s.mem_limit > 0);
    assert.equal(s.environment.ENV_FILE, '/dev/null');
  }
  assert.ok(!c.services.nginx);
  assert.equal(c.services.bot.environment.BOT_POLLING_ENABLED, 'false');
  assert.equal(c.services.worker.environment.PURCHASE_RUNTIME_MODE, 'disabled');
  assert.equal(c.services.api.environment.PAYMENT_RUNTIME_MODE, 'disabled');
  for (const service of ['api', 'admin', 'worker'])
    for (const name of [
      'FULFILLMENT_ENCRYPTION_KEY_BASE64',
      'FULFILLMENT_ENCRYPTION_KEY_VERSION',
      'FULFILLMENT_KEYRING_FILE',
    ])
      assert.equal(c.services[service].environment[name], fixture[name]);
  assert.ok(!Object.hasOwn(c.services.api.environment, 'ADMIN_SESSION_ENCRYPTION_KEY_BASE64'));
  assert.equal(c.services.admin.environment.ADMIN_API_ORIGIN, 'http://api:3001');
  for (const [name, value] of Object.entries(publicWebsite)) {
    assert.equal(c.services.admin.build.args[name], value);
    assert.equal(c.services.admin.environment[name], value);
  }
  assert.equal(c.services.admin.build.args.SUPABASE_URL, fixture.SUPABASE_URL);
  assert.equal(c.services.admin.environment.SUPABASE_SECRET_KEY, fixture.SUPABASE_SECRET_KEY);
  assert.equal(c.services.admin.environment.SUPABASE_SERVICE_ROLE_KEY, '');
  assert.ok(
    !Object.keys(c.services.admin.build.args).some((name) =>
      /SECRET|PASSWORD|SERVICE_ROLE/.test(name),
    ),
  );
  await writeFile(
    fixture.FULFILLMENT_KEYRING_HOST_FILE,
    JSON.stringify({
      fixture_v2: fixture.FULFILLMENT_ENCRYPTION_KEY_BASE64,
    }),
  );
  const mounted = spawnSync(
    'docker',
    [
      'compose',
      '--env-file',
      fixturePath,
      '-f',
      'compose.production.yml',
      '-f',
      'deploy/compose.keyring.yml',
      '--profile',
      'bot',
      'config',
      '--format',
      'json',
    ],
    {
      encoding: 'utf8',
      windowsHide: true,
      env: {
        ...Object.fromEntries(
          Object.entries(process.env).filter(([name]) =>
            /^(path|systemroot|windir|temp|tmp|userprofile|home|appdata|localappdata|programfiles|comspec|docker_host|docker_context|docker_config)$/i.test(
              name,
            ),
          ),
        ),
        SUMISTORE_API_PORT_HOST: '3301',
        SUMISTORE_ADMIN_PORT_HOST: '3300',
        CUSTOMER_WEB_BASE_URL: 'https://shop.example.invalid',
      },
    },
  );
  assert.equal(mounted.status, 0, mounted.stderr);
  const withKeyring = JSON.parse(mounted.stdout);
  for (const service of ['api', 'admin', 'worker']) {
    assert.equal(
      withKeyring.services[service].environment.FULFILLMENT_KEYRING_FILE,
      '/run/secrets/fulfillment-keyring.json',
    );
    assert.ok(
      withKeyring.services[service].secrets.some(
        (secret) =>
          secret.source === 'fulfillment-keyring' && secret.target === 'fulfillment-keyring.json',
      ),
    );
  }
  assert.equal(
    withKeyring.secrets['fulfillment-keyring'].file.replaceAll('\\', '/'),
    fixture.FULFILLMENT_KEYRING_HOST_FILE.replaceAll('\\', '/'),
  );
});
