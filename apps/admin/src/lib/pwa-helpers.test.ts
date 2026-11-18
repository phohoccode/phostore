import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  detectPwaPlatform,
  isIosSafariBrowser,
  isStandaloneDisplayMode,
  resolvePwaInstallMode,
} from './pwa-helpers';
import {
  buildServiceWorkerScript,
  LEGACY_STATIC_CACHE_PREFIX,
  STATIC_CACHE_PREFIX,
} from './pwa-sw-template';
import {
  buildCustomerServiceWorkerScript,
  CUSTOMER_LEGACY_CACHE_PREFIX,
  CUSTOMER_STATIC_CACHE_PREFIX,
} from './customer-pwa-sw-template';

test('detectPwaPlatform accurately classifies Android, iOS, iPadOS, and Desktop', () => {
  assert.equal(
    detectPwaPlatform(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36',
    ),
    'android',
  );
  assert.equal(
    detectPwaPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1',
    ),
    'ios',
  );
  assert.equal(
    detectPwaPlatform(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
      5,
      'MacIntel',
    ),
    'ios',
  );
  assert.equal(
    detectPwaPlatform(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
      0,
      'Win32',
    ),
    'desktop',
  );
});

test('isIosSafariBrowser distinguishes iOS Safari from CriOS and EdgiOS', () => {
  assert.equal(
    isIosSafariBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1',
    ),
    true,
  );
  assert.equal(
    isIosSafariBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 CriOS/130.0.6723.90 Mobile/15E148 Safari/604.1',
    ),
    false,
  );
  assert.equal(
    isIosSafariBrowser(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 EdgiOS/130.0.2849.68 Mobile/15E148 Safari/605.1.15',
    ),
    false,
  );
});

test('isStandaloneDisplayMode checks media queries, iOS navigator.standalone, and TWA referrer', () => {
  assert.equal(isStandaloneDisplayMode({ displayModeStandalone: true }), true);
  assert.equal(isStandaloneDisplayMode({ displayModeWco: true }), true);
  assert.equal(isStandaloneDisplayMode({ navigatorStandalone: true }), true);
  assert.equal(isStandaloneDisplayMode({ referrer: 'android-app://com.android.chrome' }), true);
  assert.equal(
    isStandaloneDisplayMode({ displayModeStandalone: false, navigatorStandalone: false }),
    false,
  );
});

test('resolvePwaInstallMode hides install UI in standalone and avoids fake prompt on iOS', () => {
  assert.equal(
    resolvePwaInstallMode({
      isStandalone: true,
      isInstalled: false,
      hasDeferredPrompt: true,
      platform: 'android',
      isIosSafari: false,
      supportsServiceWorker: true,
    }),
    'standalone',
  );
  assert.equal(
    resolvePwaInstallMode({
      isStandalone: false,
      isInstalled: false,
      hasDeferredPrompt: true,
      platform: 'android',
      isIosSafari: false,
      supportsServiceWorker: true,
    }),
    'prompt-ready',
  );
  assert.equal(
    resolvePwaInstallMode({
      isStandalone: false,
      isInstalled: false,
      hasDeferredPrompt: false,
      platform: 'ios',
      isIosSafari: true,
      supportsServiceWorker: true,
    }),
    'ios-safari-guide',
  );
  assert.equal(
    resolvePwaInstallMode({
      isStandalone: false,
      isInstalled: false,
      hasDeferredPrompt: false,
      platform: 'ios',
      isIosSafari: false,
      supportsServiceWorker: true,
    }),
    'ios-other-browser-guide',
  );
});

test('buildServiceWorkerScript versions caches and preserves offline fallback for admin navigation', () => {
  const script = buildServiceWorkerScript('rel-20261110');
  assert.match(script, new RegExp(`${STATIC_CACHE_PREFIX}rel-20261110`));
  assert.ok(script.includes("pathname.startsWith('/api/')"));
  assert.ok(script.includes("pathname.startsWith('/customer/')"));
  assert.ok(script.includes("pathname.startsWith('/webhooks/')"));
  assert.doesNotMatch(script, /pathname\.startsWith\('\/admin\/'\)/);
  assert.doesNotMatch(script, /pathname === '\/admin'/);
  assert.ok(script.includes("pathname.startsWith('/_next/static/')"));
  assert.ok(script.includes("request.mode === 'navigate'"));
  assert.ok(script.includes("request.method !== 'GET'"));
  assert.ok(script.includes('SKIP_WAITING'));
  assert.ok(script.includes(LEGACY_STATIC_CACHE_PREFIX));
  assert.match(script, /isOwnedCache\(name\)/);
  assert.doesNotMatch(script, /filter\(\(name\) => isLocalhost \|\| name !== STATIC_CACHE\)/);
});

test('buildCustomerServiceWorkerScript isolates the customer app and bypasses sensitive routes', () => {
  const script = buildCustomerServiceWorkerScript('rel-20261110');

  assert.match(script, new RegExp(`${CUSTOMER_STATIC_CACHE_PREFIX}rel-20261110`));
  assert.ok(script.includes(CUSTOMER_LEGACY_CACHE_PREFIX));
  assert.ok(script.includes("path.startsWith('/admin')"));
  assert.ok(script.includes("path.startsWith('/api/')"));
  assert.ok(script.includes("path.startsWith('/checkout')"));
  assert.ok(script.includes("path.startsWith('/account')"));
  assert.ok(script.includes("path.startsWith('/auth')"));
  assert.ok(script.includes("path.startsWith('/payment')"));
  assert.ok(script.includes("r.mode==='navigate'"));
  assert.ok(script.includes("path.startsWith('/_next/static/')"));
  assert.ok(script.includes('SKIP_WAITING'));
});
