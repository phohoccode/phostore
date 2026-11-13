import { loadEnvFile } from '../packages/config/src/index.ts';
import { describeDatabase, type RuntimeAppEnv } from '../packages/database/src/pool.ts';
import { customerFrontendOrigin } from '../packages/customer/src/order-access.ts';

type State = 'CONFIGURED' | 'MISSING' | 'INVALID' | 'BLOCKED';
type Row = { name: string; state: State; detail: string };

loadEnvFile();
const env = process.env;
const rows: Row[] = [];
let invalid = false;

function add(name: string, state: State, detail: string, fatal = false) {
  rows.push({ name, state, detail });
  if (fatal && state === 'INVALID') invalid = true;
}

function configured(name: string, options: { required?: boolean; placeholder?: boolean } = {}) {
  const value = env[name]?.trim();
  if (!value)
    return add(
      name,
      options.required ? 'INVALID' : 'MISSING',
      options.required ? 'required' : 'not set',
      options.required,
    );
  if (options.placeholder && /^(replace_me|placeholder|change_me)/i.test(value))
    return add(name, 'INVALID', 'placeholder value', options.required);
  add(name, 'CONFIGURED', 'set');
}

function configuredUrl(name: string, required: boolean, httpsOnly = false) {
  const value = env[name]?.trim();
  if (!value)
    return add(name, required ? 'INVALID' : 'MISSING', required ? 'required' : 'not set', required);
  try {
    const url = new URL(value);
    if (url.username || url.password || url.search || url.hash)
      return add(name, 'INVALID', 'credentials/query are not allowed', required);
    if (
      (httpsOnly && url.protocol !== 'https:') ||
      (!httpsOnly &&
        url.protocol !== 'https:' &&
        !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) ||
      url.hostname.endsWith('.invalid')
    )
      return add(name, 'INVALID', 'HTTPS is required outside local development', required);
    add(name, 'CONFIGURED', `${url.protocol}//${url.hostname}`);
  } catch {
    add(name, 'INVALID', 'invalid URL', required);
  }
}

const appEnv = env.APP_ENV ?? 'development';
if (!['development', 'test', 'production'].includes(appEnv)) {
  add('APP_ENV', 'INVALID', 'must be development, test, or production', true);
} else add('APP_ENV', 'CONFIGURED', appEnv);

if (env.NODE_ENV && !['development', 'test', 'production'].includes(env.NODE_ENV))
  add('NODE_ENV', 'INVALID', 'unsupported value', true);
else add('NODE_ENV', 'CONFIGURED', env.NODE_ENV ?? 'development');

const databaseUrl = env.DATABASE_URL?.trim();
if (!databaseUrl) {
  add('DATABASE_URL', 'INVALID', 'required for runtime services', true);
} else {
  try {
    const target = describeDatabase(databaseUrl, appEnv as RuntimeAppEnv);
    add(
      'DATABASE_URL',
      'CONFIGURED',
      `${target.kind} ${target.host}:${target.port}/${target.database} ssl=${target.sslMode}`,
    );
  } catch {
    add('DATABASE_URL', 'INVALID', 'invalid target for APP_ENV', true);
  }
}

const supabaseUrl = env.SUPABASE_URL?.trim();
if (!supabaseUrl || /^https:\/\/example\.supabase\.co$/.test(supabaseUrl))
  add(
    'SUPABASE_URL',
    'INVALID',
    'real Auth project URL required',
    env.ADMIN_BOOTSTRAP_ENABLED === 'true',
  );
else {
  try {
    const url = new URL(supabaseUrl);
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (
      (!local && (url.protocol !== 'https:' || !url.hostname.endsWith('.supabase.co'))) ||
      (url.pathname !== '' && url.pathname !== '/') ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      add('SUPABASE_URL', 'INVALID', 'Auth project origin without REST path/query required', true);
    else add('SUPABASE_URL', 'CONFIGURED', `${url.protocol}//${url.hostname}`);
  } catch {
    add('SUPABASE_URL', 'INVALID', 'invalid URL', true);
  }
}

const serverKey = env.SUPABASE_SECRET_KEY?.trim() || env.SUPABASE_SERVICE_ROLE_KEY?.trim();
add(
  'ADMIN_BOOTSTRAP_ENABLED',
  'CONFIGURED',
  env.ADMIN_BOOTSTRAP_ENABLED?.toLowerCase() === 'true'
    ? 'one-time bootstrap enabled'
    : 'disabled',
);
add(
  'SUPABASE_SERVER_KEY',
  serverKey && !/^replace_me|^placeholder/i.test(serverKey) ? 'CONFIGURED' : 'MISSING',
  serverKey ? 'server-only key set' : 'server-only Auth key required',
  env.ADMIN_BOOTSTRAP_ENABLED === 'true',
);
if (env.ADMIN_BOOTSTRAP_ENABLED?.toLowerCase() === 'true') {
  const email = env.ADMIN_BOOTSTRAP_EMAIL?.trim();
  add(
    'ADMIN_BOOTSTRAP_EMAIL',
    email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'CONFIGURED' : 'INVALID',
    email ? 'valid email configured' : 'valid email required when bootstrap is enabled',
    true,
  );
  add(
    'ADMIN_BOOTSTRAP_PASSWORD',
    env.ADMIN_BOOTSTRAP_PASSWORD && env.ADMIN_BOOTSTRAP_PASSWORD.length >= 16
      ? 'CONFIGURED'
      : 'INVALID',
    env.ADMIN_BOOTSTRAP_PASSWORD ? 'length accepted' : '16+ characters required when enabled',
    true,
  );
  const instance = env.ADMIN_BOOTSTRAP_INSTANCE_ID?.trim();
  add(
    'ADMIN_BOOTSTRAP_INSTANCE_ID',
    instance && /^[A-Za-z0-9][A-Za-z0-9._-]{2,127}$/.test(instance)
      ? 'CONFIGURED'
      : 'INVALID',
    instance ? 'stable identifier configured' : 'stable identifier required when enabled',
    true,
  );
}
configuredUrl('ADMIN_API_ORIGIN', true);
try {
  customerFrontendOrigin(env.CUSTOMER_WEB_BASE_URL, env);
  add(
    'CUSTOMER_WEB_BASE_URL',
    'CONFIGURED',
    env.CUSTOMER_WEB_BASE_URL ? 'validated customer origin' : 'development localhost default',
  );
} catch {
  add(
    'CUSTOMER_WEB_BASE_URL',
    'INVALID',
    'valid customer frontend origin required; production requires public HTTPS',
    true,
  );
}
if (
  env.ADMIN_SESSION_ENCRYPTION_KEY_BASE64 &&
  /^(replace_me|placeholder|change_me)/i.test(env.ADMIN_SESSION_ENCRYPTION_KEY_BASE64.trim())
)
  add(
    'ADMIN_SESSION_ENCRYPTION_KEY_BASE64',
    appEnv === 'production' ? 'INVALID' : 'BLOCKED',
    appEnv === 'production' ? 'placeholder value' : 'development fallback is used',
  );
else configured('ADMIN_SESSION_ENCRYPTION_KEY_BASE64', { required: appEnv === 'production' });
configured('SUMISTORE_PARTNER_API_KEY', { placeholder: true });
configuredUrl('SUMISTORE_BASE_URL', false);

if (env.LIVE_READ_ONLY_CONSENT?.toLowerCase() === 'true') {
  const key = env.SUMISTORE_PARTNER_API_KEY?.trim();
  if (!key || /^(replace_me|placeholder|change_me)/i.test(key))
    add(
      'SUPPLIER_READ_ONLY',
      'INVALID',
      'consent is enabled but partner key is missing/placeholder',
      true,
    );
  else add('SUPPLIER_READ_ONLY', 'CONFIGURED', 'GET/sync enabled by explicit consent');
} else
  add(
    'SUPPLIER_READ_ONLY',
    'BLOCKED',
    'LIVE_READ_ONLY_CONSENT is not true; no provider calls will run',
  );

const paymentMode = env.PAYMENT_RUNTIME_MODE ?? 'disabled';
if (!['disabled', 'test', 'live'].includes(paymentMode))
  add('PAYMENT_RUNTIME_MODE', 'INVALID', 'must be disabled, test, or live', true);
else if (paymentMode === 'live') {
  configured('PAYOS_CLIENT_ID', { required: true, placeholder: true });
  configured('PAYOS_API_KEY', { required: true, placeholder: true });
  configured('PAYOS_CHECKSUM_KEY', { required: true, placeholder: true });
  const payosBase = env.PAYOS_BASE_URL?.trim();
  if (!payosBase) add('PAYOS_BASE_URL', 'INVALID', 'required for live payment', true);
  else {
    try {
      const url = new URL(payosBase);
      if (url.protocol !== 'https:' || url.username || url.password)
        add('PAYOS_BASE_URL', 'INVALID', 'HTTPS origin without credentials required', true);
      else add('PAYOS_BASE_URL', 'CONFIGURED', `${url.protocol}//${url.hostname}`);
    } catch {
      add('PAYOS_BASE_URL', 'INVALID', 'invalid URL', true);
    }
  }
  configuredUrl('PAYMENT_RETURN_URL', true, true);
  configuredUrl('PAYMENT_CANCEL_URL', true, true);
  if (env.LIVE_READ_ONLY_CONSENT?.toLowerCase() !== 'true')
    add(
      'PAYMENT_LIVE_READ_ONLY_CONSENT',
      'INVALID',
      'LIVE_READ_ONLY_CONSENT=true is required for checkout stock verification',
      true,
    );
  const supplierKey = env.SUMISTORE_PARTNER_API_KEY?.trim();
  if (!supplierKey || /^(replace_me|placeholder|change_me)/i.test(supplierKey))
    add(
      'PAYMENT_SUPPLIER_PARTNER_KEY',
      'INVALID',
      'SUMISTORE_PARTNER_API_KEY is required for checkout stock verification',
      true,
    );
  else add('PAYMENT_SUPPLIER_PARTNER_KEY', 'CONFIGURED', 'checkout stock verification enabled');
  add('PAYMENT_RUNTIME_MODE', 'CONFIGURED', 'live website payment capability');
} else add('PAYMENT_RUNTIME_MODE', 'CONFIGURED', paymentMode);
const purchaseMode = env.PURCHASE_RUNTIME_MODE ?? 'disabled';
if (!['disabled', 'test', 'live'].includes(purchaseMode))
  add('PURCHASE_RUNTIME_MODE', 'INVALID', 'must be disabled, test, or live', true);
else if (purchaseMode === 'live') {
  configured('SUMISTORE_PARTNER_API_KEY', { required: true, placeholder: true });
  add('PURCHASE_RUNTIME_MODE', 'CONFIGURED', 'live supplier purchase capability');
} else add('PURCHASE_RUNTIME_MODE', 'CONFIGURED', purchaseMode);

console.log('SumiStore configuration check (no secrets or raw URLs)');
console.log('NAME                             STATE        DETAIL');
for (const row of rows) console.log(`${row.name.padEnd(32)} ${row.state.padEnd(12)} ${row.detail}`);
process.exitCode = invalid ? 1 : 0;
