// Test-only production entrypoint acceptance. Providers are TLS stubs on an internal network.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes, createHash } from 'node:crypto';
import { mkdtemp, writeFile, readFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join, sep, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Buffer } from 'node:buffer';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from '@playwright/test';
const root = fileURLToPath(new URL('../../', import.meta.url));
const evidence = resolve(root, 'docs/deploy-audit/evidence');
await mkdir(evidence, { recursive: true });
const scratch = await mkdtemp(join(tmpdir(), 'sumistore-deploy-test-'));
const image = 'sumistore-qa:deploy-local-20261108',
  project = 'sumistore-deploy-test-' + randomBytes(3).toString('hex');
const result = {
  startedAt: new Date().toISOString(),
  status: 'RUNNING',
  image,
  network: 'internal, no provider egress',
  steps: [],
  browser: [],
  security: {},
  externalMoneyMovement: 'NOT_PERFORMED',
};
const password = randomBytes(24).toString('hex'),
  sessionKey = randomBytes(32).toString('base64'),
  v1 = randomBytes(32).toString('base64'),
  v2 = randomBytes(32).toString('base64');
const secretValues = [password, sessionKey, v1, v2];
const redact = (s) =>
  secretValues
    .reduce((v, k) => v.split(k).join('[REDACTED]'), String(s))
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/g, '[DB_REDACTED]');
const step = (name, value) => {
  result.steps.push({ name, at: new Date().toISOString(), ...value });
  console.log(JSON.stringify({ step: name, ...value }));
};
const command = (bin, args, allowFailure = false) => {
  const r = spawnSync(bin, args, {
    cwd: root,
    encoding: 'utf8',
    env: {
      ...Object.fromEntries(
        Object.entries(process.env).filter(([name]) =>
          /^(path|systemroot|windir|temp|tmp|userprofile|home|appdata|localappdata|docker_host|docker_context|docker_config|programfiles|comspec)$/i.test(
            name,
          ),
        ),
      ),
      ...baseEnv,
    },
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (r.status !== 0 && !allowFailure)
    throw new Error(`COMMAND_FAILED_${bin}_${r.status}_${redact((r.stderr || '').slice(-1000))}`);
  return r;
};
const baseEnv = {
  SUMISTORE_RELEASE: 'deploy-local-20261108',
  SUMISTORE_API_PORT_HOST: '13401',
  SUMISTORE_ADMIN_PORT_HOST: '13400',
  APP_ENV: 'test',
  DATABASE_URL: `postgresql://auditor:${password}@db:5432/audit`,
  SUPABASE_URL: 'https://audit.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'isolated-auth-service-key',
  ADMIN_ALLOWED_ORIGINS: 'http://127.0.0.1:34400',
  ADMIN_SESSION_ENCRYPTION_KEY_BASE64: sessionKey,
  BOT_CALLBACK_SECRET: 'isolated-docker-callback-32-characters',
  PAYMENT_RUNTIME_MODE: 'disabled',
  PURCHASE_RUNTIME_MODE: 'disabled',
  BOT_POLLING_ENABLED: 'false',
  TELEGRAM_UPDATE_MODE: 'polling',
  TELEGRAM_BOT_TOKEN: '12345:ISOLATED_DOCKER_TOKEN_123456789',
  SALES_MAINTENANCE: 'true',
  LIVE_READ_ONLY_CONSENT: 'false',
  SUMISTORE_PARTNER_API_KEY: 'isolated-docker-supplier-key',
  CUSTOMER_WEB_BASE_URL: 'https://shop.example.com',
  FULFILLMENT_ENCRYPTION_KEY_VERSION: 'v2',
  FULFILLMENT_KEYRING_FILE: '/scratch/keyring.json',
  WORKER_LEASE_SECONDS: '6',
  WORKER_HEARTBEAT_SECONDS: '1',
};
const envFile = join(scratch, 'compose.env'),
  override = join(scratch, 'compose.json');
const persistEnv = () =>
  writeFile(
    envFile,
    Object.entries(baseEnv)
      .map(([k, v]) => `${k}=${v}`)
      .join('\n'),
  );
const ca = { NODE_EXTRA_CA_CERTS: '/scratch/tls.crt' };
const mount = [{ type: 'bind', source: scratch, target: '/scratch', read_only: true }];
const compose = {
  services: {
    api: { image: 'sumistore-api:deploy-local-20261108', environment: { ...ca }, volumes: mount },
    admin: {
      image: 'sumistore-admin:deploy-local-20261108',
      environment: { ...ca, ADMIN_SESSION_SECURE_COOKIE: 'false' },
      volumes: mount,
    },
    bot: { image: 'sumistore-bot:deploy-local-20261108', environment: { ...ca }, volumes: mount },
    worker: { image: 'sumistore-worker:deploy-local-20261108', environment: { ...ca }, volumes: mount },
    db: {
      image: 'postgres:16-alpine',
      restart: 'no',
      environment: { POSTGRES_USER: 'auditor', POSTGRES_PASSWORD: password, POSTGRES_DB: 'audit' },
      volumes: ['auditdb:/var/lib/postgresql/data'],
      healthcheck: {
        test: ['CMD-SHELL', 'pg_isready -U auditor -d audit'],
        interval: '1s',
        timeout: '3s',
        retries: 30,
      },
      networks: ['internal'],
    },
    providers: {
      image,
      user: 'root',
      restart: 'no',
      command: ['node', '/harness/provider.mjs'],
      volumes: [
        ...mount,
        {
          type: 'bind',
          source: resolve(root, 'tests/deploy'),
          target: '/harness',
          read_only: true,
        },
      ],
      networks: {
        internal: {
          aliases: [
            'sumistore.me',
            'api.telegram.org',
            'audit.supabase.co',
            'api-merchant.payos.vn',
          ],
        },
      },
    },
    gateway: {
      image: 'nginx:1.27-alpine',
      restart: 'no',
      depends_on: { admin: { condition: 'service_healthy' } },
      ports: ['127.0.0.1:34400:3000', '127.0.0.1:34401:3001', '127.0.0.1:34402:8081'],
      volumes: [
        {
          type: 'bind',
          source: join(scratch, 'gateway.conf'),
          target: '/etc/nginx/conf.d/default.conf',
          read_only: true,
        },
      ],
      networks: ['internal', 'edge'],
    },
    fixture: {
      image,
      user: 'root',
      profiles: ['fixture'],
      environment: {
        NODE_ENV: 'test',
        APP_ENV: 'test',
        DATABASE_URL: baseEnv.DATABASE_URL.replace('@db:', '@127.0.0.1:'),
        LOCAL_DATABASE_ALLOW_NONLOOPBACK: 'true',
        PAYMENT_RUNTIME_MODE: 'disabled',
        PURCHASE_RUNTIME_MODE: 'disabled',
      },
      volumes: [
        { type: 'bind', source: scratch, target: '/scratch' },
        {
          type: 'bind',
          source: resolve(root, 'tests/deploy'),
          target: '/harness',
          read_only: true,
        },
      ],
      command: ['node', '/harness/fixtures.mjs'],
      network_mode: 'service:db',
    },
  },
  networks: { internal: { internal: true }, edge: {} },
  volumes: { auditdb: {} },
};
const dc = (args, allow = false) =>
  command(
    'docker',
    [
      'compose',
      '--project-name',
      project,
      '--env-file',
      envFile,
      '-f',
      'compose.production.yml',
      '-f',
      override,
      ...args,
    ],
    allow,
  );
const fixtures = (mode) => {
  const r = dc(['run', '--rm', '--no-deps', 'fixture', 'node', '/harness/fixtures.mjs', mode]);
  if (mode === 'inspect') return JSON.parse(r.stdout.trim().split('\n').at(-1));
};
const fetchJson = async (path) => (await fetch('http://127.0.0.1:34402' + path)).json();
async function waitFor(name, fn, timeout = 90000) {
  const at = Date.now();
  let last;
  while (Date.now() - at < timeout) {
    try {
      last = await fn();
      if (last) return last;
    } catch {
      /* Startup/recovery remains bounded by deadline. */
    }
    await delay(500);
  }
  throw new Error(`WAIT_TIMEOUT_${name}`);
}
let browser;
const serviceImageIds=()=>Object.fromEntries(['api','admin','bot','worker'].map(service=>[service,command('docker',['image','inspect','sumistore-'+service+':deploy-local-20261108','--format','{{.Id}}']).stdout.trim()]));
try {
  result.releaseSourceHash=JSON.parse(await readFile(join(evidence,'build-inputs.json'),'utf8')).sourceHash;
  result.serviceImageIdsAtStart=serviceImageIds();
  result.imageIdAtStart = command('docker', [
    'image',
    'inspect',
    image,
    '--format',
    '{{.Id}}',
  ]).stdout.trim();
  await writeFile(join(scratch, 'keyring.json'), JSON.stringify({ v1, v2 }), { mode: 0o600 });
  command('openssl', [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-days',
    '2',
    '-keyout',
    join(scratch, 'tls.key'),
    '-out',
    join(scratch, 'tls.crt'),
    '-subj',
    '/CN=isolated-deploy-test',
    '-addext',
    'subjectAltName=DNS:sumistore.me,DNS:api.telegram.org,DNS:audit.supabase.co,DNS:api-merchant.payos.vn',
  ]);
  await persistEnv();
  await writeFile(
    join(scratch, 'gateway.conf'),
    [
      'server { listen 3000; resolver 127.0.0.11 valid=1s ipv6=off; set $target http://admin:3000; location / { proxy_pass $target; proxy_set_header Host $http_host; } }',
      'server { listen 3001; resolver 127.0.0.11 valid=1s ipv6=off; set $target http://api:3001; location / { proxy_pass $target; } }',
      'server { listen 8081; resolver 127.0.0.11 valid=1s ipv6=off; set $admin http://admin:3000; set $api http://api:3001; set $providers http://providers:8081; location ~ ^/(admin|health|ready)(/|$) { return 404; } location = /metrics { proxy_pass $providers; } location ~ ^/(health|ready|webhooks|payment)(/|$) { proxy_pass $api; } location / { proxy_pass $admin; proxy_set_header Host $http_host; } }',
    ].join('\n'),
  );
  await writeFile(override, JSON.stringify(compose, null, 2));
  dc(['config', '--quiet']);
  const config = JSON.parse(dc(['--profile', 'bot', 'config', '--format', 'json']).stdout);
  assert.equal(config.services.bot.environment.BOT_POLLING_ENABLED, 'false');
  assert.equal(config.services.worker.environment.PURCHASE_RUNTIME_MODE, 'disabled');
  assert.equal(config.networks.internal.internal, true);
  assert.equal(config.services.api.healthcheck.test.at(-1).includes('/ready'), true);
  step('compose-contract-safe-defaults', { pass: true });
  const configEnv={ENV_FILE:'/dev/null',APP_ENV:'production',NODE_ENV:'production',DATABASE_URL:'postgresql://fixture:invalid@db.fixture.supabase.co:5432/postgres?sslmode=require',SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'isolated-auth-key',ADMIN_SESSION_ENCRYPTION_KEY_BASE64:sessionKey,ADMIN_ALLOWED_ORIGINS:'https://shop.example.invalid',SALES_MAINTENANCE:'true',BOT_POLLING_ENABLED:'false',LIVE_READ_ONLY_CONSENT:'false',ADMIN_BOOTSTRAP_ENABLED:'false',PAYMENT_RUNTIME_MODE:'disabled',PURCHASE_RUNTIME_MODE:'disabled'};
  const preflight=command('docker',['run','--rm','--network','none',...Object.entries(configEnv).flatMap(([k,v])=>['-e',k+'='+v]),'sumistore-api:deploy-local-20261108','node','deploy/preflight.mjs']);
  result.preflight=JSON.parse(preflight.stdout);assert.equal(result.preflight.status,'PASS_CONFIG');
  step('container-operator-preflight',{pass:true,database:result.preflight.database,providerConnectivity:result.preflight.providerConnectivity});
  dc(['up', '-d', '--no-build', 'db', 'providers']);
  await waitFor(
    'db',
    () =>
      JSON.parse(command('docker', ['inspect', dc(['ps', '-q', 'db']).stdout.trim()]).stdout)[0]
        .State.Health.Status === 'healthy',
  );
  fixtures('prepare');
  const state = JSON.parse(await readFile(join(scratch, 'state.json'), 'utf8'));
  assert.match(state.schema, /^test_[a-f0-9]+$/);
  const url = new URL(baseEnv.DATABASE_URL);
  url.searchParams.set('options', `-c search_path=${state.schema},public`);
  baseEnv.DATABASE_URL = url.toString();
  await persistEnv();
  dc(['up', '-d', '--no-build', 'api', 'admin', 'worker', 'gateway']);
  await waitFor(
    'api-ready',
    async () => (await fetch('http://127.0.0.1:34401/ready')).status === 200,
  );
  await waitFor('admin', async () => (await fetch('http://127.0.0.1:34400/login')).status === 200);
  await waitFor(
    'worker-health',
    () => dc(['exec', '-T', 'worker', 'node', 'dist/health.js'], true).status === 0,
  );
  const disabled = JSON.parse(
    dc(['exec', '-T', 'worker', 'node', 'dist/health.js']).stdout,
  );
  assert.equal(disabled.status, 'DISABLED');
  assert.equal(disabled.capabilities.purchase, 'DISABLED');
  const metricsBefore = await fetchJson('/metrics');
  assert.equal(metricsBefore.supplierPosts, 0);
  assert.equal(metricsBefore.telegramDocuments, 0);
  const botDisabled = dc(['run', '--rm', '--no-deps', 'bot']);
  assert.match(botDisabled.stdout, /"status":"disabled"/);
  step('disabled-processes', {
    pass: true,
    worker: disabled,
    botExit: botDisabled.status,
    providerWrites: 0,
  });
  baseEnv.PURCHASE_RUNTIME_MODE = 'live';
  baseEnv.LIVE_READ_ONLY_CONSENT = 'true';
  baseEnv.BOT_POLLING_ENABLED = 'true';
  await persistEnv();
  dc(['up', '-d', '--no-build', '--no-deps', 'worker', 'bot']);
  await waitFor(
    'bot-consumer',
    () => dc(['exec', '-T', 'bot', 'node', 'dist/health.js'], true).status === 0,
  );
  await waitFor('purchase-delivery', async () => {
    const m = await fetchJson('/metrics');
    return m.supplierPosts === 1 && m.telegramDocuments === 1;
  });
  let inspection = fixtures('inspect');
  assert.equal(inspection.updates, 2);
  assert.equal(inspection.orders.filter((o) => o.fulfillment_state === 'DELIVERED').length, 2);
  assert.deepEqual(
    inspection.versions.map((v) => v.key_version),
    ['v1', 'v2'],
  );
  step('enabled-runtime', { pass: true, db: inspection, metrics: await fetchJson('/metrics') });
  fixtures('links');
  const linksState = JSON.parse(await readFile(join(scratch, 'state.json'), 'utf8'));
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const adminPage = await adminContext.newPage();
  await adminPage.goto('http://127.0.0.1:34400/login');
  await adminPage.locator('#email').fill('fixture@example.invalid');
  await adminPage.locator('#password').fill('isolated-password');
  const authResponse = adminPage.waitForResponse((r) => r.url().endsWith('/api/admin/auth/login'));
  await adminPage.getByRole('button', { name: /Đăng nhập hệ thống/i }).click();
  const loginResponse = await authResponse;
  const loginBody = await loginResponse.json();
  const apiDiagnostic = dc([
    'exec',
    '-T',
    'admin',
    'node',
    '-e',
    `fetch(process.env.ADMIN_API_ORIGIN+'/admin/catalog/health',{headers:{authorization:'Bearer isolated-access-token-long-enough'}}).then(async r=>console.log(JSON.stringify({origin:process.env.ADMIN_API_ORIGIN,status:r.status,body:await r.json()}))).catch(e=>console.log(JSON.stringify({code:e.cause?.code||'FETCH_FAILED'})))`,
  ]);
  result.adminDiagnostic = JSON.parse(apiDiagnostic.stdout.trim());
  step('login-response', {
    status: loginResponse.status(),
    errorCode: loginBody?.error?.code || null,
  });
  assert.equal(loginResponse.status(), 200);
  await adminPage.waitForURL((u) => u.pathname !== '/login');
  await adminPage.goto('http://127.0.0.1:34400/orders');
  const bff = await adminPage.evaluate(async () => {
    const r = await fetch('/api/admin/orders');
    const b = await r.json();
    return { status: r.status, keys: Object.keys(b) };
  });
  assert.equal(bff.status, 200);
  await adminPage.screenshot({path:join(evidence,'browser-admin-desktop.png'),fullPage:true});
  step('admin-real-login-bff', {
    pass: true,
    ...bff,
    authBoundary: 'isolated TLS Supabase adapter',
  });
  for (const width of [1440, 390]) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      acceptDownloads: true,
      serviceWorkers: 'block',
    });
    const network = [];
    let pageErrors = 0;
    await context.route('**/*', async (route) => {
      const req = route.request(),
        u = new URL(req.url());
      if (u.origin !== 'https://shop.example.com') {
        await route.abort();
        return;
      }
      const response = await route.fetch({
        url: `http://127.0.0.1:34400${u.pathname}${u.search}`,
        headers: { ...req.headers(), host: 'shop.example.com' },
        maxRedirects: 0,
      });
      if (u.pathname.startsWith('/api/customer'))
        network.push({
          method: req.method(),
          path: u.pathname.replace(/SS[A-Z0-9]+/g, '[ORDER]'),
          status: response.status(),
        });
      await route.fulfill({ response });
    });
    const page = await context.newPage();
    page.on('pageerror', () => {
      pageErrors++;
    });
    for (const version of ['old', 'current']) {
      await page.goto(linksState.links[state.codes[version]]);
      await page.getByRole('button', { name: /Mở đơn/i }).click();
      await page.waitForURL(`**/customer/orders/${state.codes[version]}`);
      await page.getByText(state.codes[version], { exact: false }).first().waitFor();
      await page.reload();
      const responsePromise = page.waitForResponse((r) =>
        new URL(r.url()).pathname.endsWith('/download'),
      );
      const downloadPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: /Tải.*ZIP|Download/i }).click();
      assert.equal((await responsePromise).status(), 200);
      const download = await downloadPromise;
      const chunks = [];
      for await (const chunk of await download.createReadStream()) chunks.push(chunk);
      const zip = Buffer.concat(chunks);
      assert.equal(zip.readUInt32LE(0), 0x04034b50);
      result.browser.push({
        width,
        version: version === 'old' ? 'v1' : 'v2',
        download: 200,
        zipSha256: createHash('sha256').update(zip).digest('hex'),
        overflow: await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        ),
        pageErrors,
      });
      await page.screenshot({path:join(evidence,`browser-p10-${width}-${version}.png`),fullPage:true});
    }
    const denied = await page.evaluate(async (code) => {
      const r = await fetch(`/api/customer/orders/${code}/download`, { method: 'POST' });
      return r.status;
    }, state.codes.current);
    assert.equal(denied, 403);
    result.browser.push({ width, negativeCSRF: denied, network, pageErrors });
    await context.close();
    // Links are one-time; issue new links through the real repository for the next viewport.
    fixtures('links');
    Object.assign(linksState, JSON.parse(await readFile(join(scratch, 'state.json'), 'utf8')));
  }
  await browser.close();
  browser = undefined;
  step('p10-browser-production-build', { pass: true, cases: result.browser.length });

  const proxyChecks=[];
  for(const [path,status] of [['/login',200],['/api/ready',200],['/api/admin/auth/session',200],['/webhooks/payos',[401,404]],['/admin/orders',404],['/ready',404]]) {
    const r=await fetch('http://127.0.0.1:34402'+path,{redirect:'manual'});
    proxyChecks.push({path,status:r.status,expected:status});assert.ok(Array.isArray(status)?status.includes(r.status):r.status===status, `${path}:${r.status}`);
  }
  const malformed=await fetch('http://127.0.0.1:34402/webhooks/payos',{method:'POST',headers:{'content-type':'application/json'},body:'{"invalid":true}'});
  assert.ok([400,401,503].includes(malformed.status));
  const anonymous=await fetch('http://127.0.0.1:34401/admin/orders');assert.equal(anonymous.status,404);
  const staticPage=await fetch('http://127.0.0.1:34402/login');const html=await staticPage.text();const asset=html.match(/src="([^"]*_next\/static\/[^"]+)"/)?.[1];assert.ok(asset);assert.equal((await fetch('http://127.0.0.1:34402'+asset)).status,200);
  step('public-proxy-static-security',{pass:true,checks:proxyChecks,malformedWebhook:malformed.status,anonymousAdmin:anonymous.status});
  const smoke=command(process.execPath,['deploy/smoke.mjs','--base-url=http://127.0.0.1:34402']);
  result.smoke=JSON.parse(smoke.stdout);
  assert.equal(smoke.status,0);
  step('operator-smoke',{pass:true,checks:result.smoke.checks});
  const restartedAPI=dc(['restart','-t','30','api']);assert.equal(restartedAPI.status,0);
  await waitFor('api-restart',async()=>(await fetch('http://127.0.0.1:34401/ready')).status===200);
  step('api-restart',{pass:true});
  // Exercise DNS failure and replacement, not just a same-IP restart.
  const oldAPI=dc(['ps','-q','api']).stdout.trim();
  const apiNetwork=JSON.parse(command('docker',['inspect',oldAPI]).stdout)[0].NetworkSettings.Networks;
  const networkName=Object.keys(apiNetwork).find(n=>n.endsWith('_internal'));
  assert.ok(networkName);
  command('docker',['network','disconnect',networkName,oldAPI]);
  await waitFor('api-dns-failure',async()=>(await fetch('http://127.0.0.1:34402/api/ready')).status===503);
  command('docker',['network','connect','--alias','api',networkName,oldAPI]);
  dc(['up','-d','--no-build','--no-deps','--force-recreate','api']);
  const newAPI=dc(['ps','-q','api']).stdout.trim();assert.notEqual(newAPI,oldAPI);
  await waitFor('api-recreate-proxy-recovery',async()=>(await fetch('http://127.0.0.1:34402/api/ready')).status===200);
  await waitFor('api-recreate-webhook-recovery',async()=>(await fetch('http://127.0.0.1:34402/webhooks/payos')).status===404);
  step('api-dns-replacement-recovery',{pass:true,duringDisconnection:503,recovered:200,webhookGet:404});
  const stats=dc(['stats','--no-stream','--format','{{.Name}} {{.MemUsage}} {{.CPUPerc}}']);
  result.resources=stats.stdout;
  fixtures('remove0027');
  await delay(5500);
  assert.equal((await fetch('http://127.0.0.1:34401/health')).status, 200);
  assert.equal((await fetch('http://127.0.0.1:34401/ready')).status, 503);
  fixtures('restore0027');
  await waitFor(
    'manifest-recovery',
    async () => (await fetch('http://127.0.0.1:34401/ready')).status === 200,
  );
  fixtures('bad0026');
  await delay(5500);
  assert.equal((await fetch('http://127.0.0.1:34401/ready')).status, 503);
  fixtures('restore0026');
  await waitFor(
    'historical-compatible',
    async () => (await fetch('http://127.0.0.1:34401/ready')).status === 200,
  );
  dc(['stop', '-t', '5', 'db']);
  assert.equal((await fetch('http://127.0.0.1:34401/health')).status, 200);
  assert.equal((await fetch('http://127.0.0.1:34401/ready')).status, 503);
  await delay(3500);
  assert.notEqual(
    dc(['exec', '-T', 'worker', 'node', 'dist/health.js'], true).status,
    0,
  );
  dc(['start', 'db']);
  await waitFor(
    'database-recovery',
    async () => (await fetch('http://127.0.0.1:34401/ready')).status === 200,
  );
  await waitFor(
    'worker-recovery',
    () => dc(['exec', '-T', 'worker', 'node', 'dist/health.js'], true).status === 0,
  );
  step('readiness-degradation-recovery', {
    pass: true,
    missing0027: 503,
    bad0026: 503,
    dbDown: 503,
    livenessDuringOutage: 200,
  });
  const beforeRestart = await fetchJson('/metrics');
  dc(['restart', '-t', '30', 'worker', 'bot']);
  await waitFor(
    'bot-restarted',
    () => dc(['exec', '-T', 'bot', 'node', 'dist/health.js'], true).status === 0,
  );
  await delay(2000);
  const afterRestart = await fetchJson('/metrics');
  assert.equal(afterRestart.supplierPosts, beforeRestart.supplierPosts);
  assert.equal(afterRestart.telegramDocuments, beforeRestart.telegramDocuments);
  step('restart-no-duplicate', { pass: true });
  dc(['stop', '-t', '30', 'bot']);
  await fetchJson('/webhook-on');
  const conflict = dc(['run', '--rm', '--no-deps', 'bot'], true);
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stderr + conflict.stdout, /TELEGRAM_WEBHOOK_CONFLICT/);
  await fetchJson('/webhook-off');
  const incomplete = dc(
    [
      'run',
      '--rm',
      '--no-deps',
      '-e',
      'FULFILLMENT_KEYRING_FILE=',
      '-e',
      'FULFILLMENT_ENCRYPTION_KEY_BASE64=',
      'worker',
    ],
    true,
  );
  assert.notEqual(incomplete.status, 0);
  assert.match(incomplete.stderr + incomplete.stdout, /FULFILLMENT_LIVE_CONFIG_INVALID/);
  step('fail-closed-config-webhook', { pass: true });
  const metrics = await fetchJson('/metrics');
  assert.equal(metrics.deleteWebhook, 0);
  assert.equal(metrics.paymentWrites, 0);
  assert.equal(metrics.unexpected, 0);
  result.metrics = metrics;
  result.db = fixtures('inspect');
  const databaseContainer = dc(['ps', '-q', 'db']).stdout.trim();
  const dump = command('docker', [
    'exec',
    databaseContainer,
    'pg_dump',
    '-U',
    'auditor',
    '-d',
    'audit',
    '--schema',
    state.schema,
    '--no-owner',
    '--no-acl',
  ]);
  command('docker', [
    'exec',
    databaseContainer,
    'psql',
    '-U',
    'auditor',
    '-d',
    'audit',
    '-v',
    'ON_ERROR_STOP=1',
    '-c',
    'CREATE DATABASE restored',
  ]);
  const restored = spawnSync(
    'docker',
    [
      'exec',
      '-i',
      databaseContainer,
      'psql',
      '-U',
      'auditor',
      '-d',
      'restored',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input: dump.stdout, encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
  );
  assert.equal(restored.status, 0, 'Isolated database dump/restore');
  const restoreCheck = JSON.parse(
    dc([
      'run',
      '--rm',
      '--no-deps',
      'fixture',
      'node',
      '/harness/fixtures.mjs',
      'restorecheck',
    ]).stdout.trim(),
  );
  assert.equal(restoreCheck.statesUnchanged, true);
  assert.deepEqual(restoreCheck.versions, ['v1', 'v2']);
  step('isolated-db-key-restore', { pass: true, ...restoreCheck });
  const log = dc(['logs', '--no-color', 'api', 'admin', 'bot', 'worker', 'gateway']);
  const rawLogs = log.stdout + log.stderr;
  for (const value of secretValues)
    assert.ok(!rawLogs.includes(value), 'No configured key in service logs');
  assert.ok(!rawLogs.includes('ISOLATED_OLD_ENTITLEMENT'));
  assert.ok(!rawLogs.includes('ISOLATED_PASSWORD'));
  await writeFile(join(evidence, 'compose-services.txt'), redact(rawLogs));
  const imageId = command('docker', [
    'image',
    'inspect',
    image,
    '--format',
    '{{.Id}}',
  ]).stdout.trim();
  result.imageId = imageId;
  assert.equal(imageId, result.imageIdAtStart, 'Image must remain immutable during acceptance');
  result.serviceImageIdsAtEnd=serviceImageIds();
  assert.deepEqual(result.serviceImageIdsAtEnd,result.serviceImageIdsAtStart,'Service images must remain immutable during acceptance');
  const scan = command('docker', [
    'run',
    '--rm',
    '--network',
    'none',
    '--entrypoint',
    'node',
    image,
    '-e',
    `const fs=require('fs');const findings=[];function walk(p){for(const e of fs.readdirSync(p,{withFileTypes:true})){if(e.name==='node_modules')continue;const q=p+'/'+e.name;if(e.isDirectory()){if(e.name==='.git'||e.name==='secrets')findings.push(q);else walk(q)}else if(/^\\.env(\\.|$)/.test(e.name)||/\\.(pem|key)$/.test(e.name))findings.push(q)}}walk('/app');console.log(JSON.stringify(findings))`,
  ]);
  result.security.imageSensitiveFiles = JSON.parse(scan.stdout);
  assert.deepEqual(result.security.imageSensitiveFiles, []);
  result.status = 'PASS_ISOLATED';
} catch (error) {
  result.status = 'FAIL';
  result.failure = redact(error instanceof Error ? error.message : 'TEST_FAILED');
  console.log(JSON.stringify({ status: result.status, failure: result.failure }));
  process.exitCode = 1;
  try {
    result.metrics = await fetchJson('/metrics');
  } catch {
    /* Provider may not have started. */
  }
} finally {
  await browser?.close();
  try {
    const logs = dc(['logs', '--no-color', 'api', 'admin', 'bot', 'worker', 'gateway'], true);
    await writeFile(join(evidence, 'compose-services.txt'), redact(logs.stdout + logs.stderr));
  } catch {
    /* Keep original failure if teardown logs are unavailable. */
  }
  dc(['--profile', 'bot', 'down', '--volumes', '--remove-orphans', '--timeout', '30'], true);
  result.finishedAt = new Date().toISOString();
  await writeFile(join(evidence, 'compose-acceptance.json'), JSON.stringify(result, null, 2));
  assert.ok(resolve(scratch).startsWith(resolve(tmpdir())+sep) && basename(scratch).startsWith('sumistore-deploy-test-'));
  await rm(scratch, { recursive: true, force: true });
  console.log(JSON.stringify({ status: result.status, evidence: 'compose-acceptance.json' }));
}
