import { CustomerRepository, type CustomerRepositoryOptions } from '@sumistore/customer';
import {
  DisabledQrPayosPort,
  LiveQrPayosAdapter,
  SyntheticQrProvider,
  liveSdk,
} from '@sumistore/payos';
import { loadFulfillmentKeyring } from '@sumistore/security';
import {
  LEGACY_SUPPLIER_ID,
  SumistoreSupplierAdapter,
  SupplierAvailabilityService,
  SupplierRegistry,
  createSupplierAdapter,
  createCanbosoSupplierAdapter,
  createVuaviaSupplierAdapter,
  createNghienaiSupplierAdapter,
  createLehaiSupplierAdapter,
  type AvailabilityResult,
  type SupplierAdapterEnv,
} from '@sumistore/sumistore';
import type { SupplierRegistry as SupplierRegistryType } from '@sumistore/sumistore';
import type { Pool } from 'pg';
import { PaymentEngine } from './payment-engine.js';
import { createSupplierFundingPreflight } from './supplier-funding.js';

export function createStockPreflight(
  pool: Pool,
  customer: CustomerRepositoryOptions,
  supplierEnv: SupplierAdapterEnv = process.env,
) {
  let service: SupplierAvailabilityService | undefined;
  try {
    const registry = new SupplierRegistry();
    registry.register(new SumistoreSupplierAdapter(createSupplierAdapter(supplierEnv)));
    service = new SupplierAvailabilityService(registry.catalog(LEGACY_SUPPLIER_ID));
  } catch {
    /* Missing read consent fails closed at checkout. */
  }
  return async (token: string, quantity: number): Promise<AvailabilityResult> => {
    const snapshot = await new CustomerRepository(pool, customer).checkoutSnapshot(token, false);
    if (!snapshot || !service)
      return {
        status: 'UNKNOWN',
        stockQty: null,
        unitCostVnd: null,
        checkedAt: new Date().toISOString(),
        reason: snapshot ? 'SUPPLIER_CONFIG_OR_CONSENT_MISSING' : 'PRODUCT_UNAVAILABLE',
      };
    const result = await service.check(snapshot.supplierProductId, quantity, snapshot.costVnd);
    await pool.query(
      `UPDATE supplier_products SET availability_checked_at=$2,availability_status=$3,
      availability_reason=$4,availability_source='PARTNER_PRODUCT_GET',availability_stock_qty=$5,availability_cost_vnd=$6
      WHERE supplier_product_id=$1 AND (availability_checked_at IS NULL OR availability_checked_at<=$2)`,
      [
        snapshot.supplierProductId,
        result.checkedAt,
        result.status,
        result.reason,
        result.stockQty,
        result.unitCostVnd,
      ],
    );
    return result;
  };
}

type PaymentRuntimeEnv = {
  PAYMENT_RUNTIME_MODE: 'disabled' | 'test' | 'live';
  PURCHASE_RUNTIME_MODE?: 'disabled' | 'test' | 'live';
  PAYOS_CLIENT_ID?: string | undefined;
  PAYOS_API_KEY?: string | undefined;
  PAYOS_CHECKSUM_KEY?: string | undefined;
  PAYOS_BASE_URL: string;
  PAYOS_REQUEST_TIMEOUT_MS: number;
  PAYOS_MAX_RETRIES: number;
  PAYMENT_RETURN_URL?: string | undefined;
  PAYMENT_CANCEL_URL?: string | undefined;
  BOT_TEST_MODE: boolean;
  BOT_TEST_USER_IDS: string;
  PAYMENT_LINK_TTL_SECONDS: number;
  SALES_MAINTENANCE: boolean;
  LIVE_READ_ONLY_CONSENT?: boolean | undefined;
  SUMISTORE_PARTNER_API_KEY?: string | undefined;
  SUMISTORE_BASE_URL?: string | undefined;
  SUMISTORE_REQUEST_TIMEOUT_MS?: number | undefined;
  SUMISTORE_MAX_RETRIES?: number | undefined;
  SUMISTORE_MIN_INTERVAL_MS?: number | undefined;
  CANBOSO_PURCHASE_ENABLED?: boolean | undefined;
  CANBOSO_BUYER_API_KEY?: string | undefined;
  CANBOSO_READ_ONLY_ENABLED?: boolean | undefined;
  VUAVIA_API_KEY?: string | undefined;
  NGHIENAI_API_KEY?: string | undefined;
  NGHIENAI_PURCHASE_ENABLED?: boolean | undefined;
  LEHAI_API_KEY?: string | undefined;
  LEHAI_PURCHASE_ENABLED?: boolean | undefined;
  FULFILLMENT_ENCRYPTION_KEY_VERSION?: string | undefined;
  FULFILLMENT_ENCRYPTION_KEY_BASE64?: string | undefined;
  FULFILLMENT_KEYRING_FILE?: string | undefined;
  ADMIN_SESSION_ENCRYPTION_KEY_BASE64?: string | undefined;
  SUPPLIER_BALANCE_PREFLIGHT_ENABLED?: boolean | undefined;
  WALLET_TOPUP_ENABLED?: boolean | undefined;
  WALLET_CHECKOUT_ENABLED?: boolean | undefined;
};

function createSupplierFundingRegistry(env: PaymentRuntimeEnv): SupplierRegistry {
  const registry = new SupplierRegistry();
  try {
    registry.register(new SumistoreSupplierAdapter(createSupplierAdapter(env)));
  } catch {
    // Unconfigured legacy supplier remains unavailable until its read gate is opened.
  }
  registry.register(
    createCanbosoSupplierAdapter({
      ...(env.CANBOSO_BUYER_API_KEY ? { buyerKey: env.CANBOSO_BUYER_API_KEY } : {}),
      ...(env.CANBOSO_READ_ONLY_ENABLED !== undefined
        ? { readOnlyEnabled: env.CANBOSO_READ_ONLY_ENABLED }
        : {}),
    }),
  );
  registry.register(
    createVuaviaSupplierAdapter(env.VUAVIA_API_KEY ? { apiKey: env.VUAVIA_API_KEY } : {}),
  );
  registry.register(
    createNghienaiSupplierAdapter(env.NGHIENAI_API_KEY ? { apiKey: env.NGHIENAI_API_KEY } : {}),
  );
  registry.register(
    createLehaiSupplierAdapter(env.LEHAI_API_KEY ? { apiKey: env.LEHAI_API_KEY } : {}),
  );
  return registry;
}

/** Safe names only; values and provider responses are never included. */
export function livePaymentConfigurationIssues(env: PaymentRuntimeEnv): string[] {
  const issues: string[] = [];
  const credentials: [string, string | undefined][] = [
    ['PAYOS_CLIENT_ID', env.PAYOS_CLIENT_ID],
    ['PAYOS_API_KEY', env.PAYOS_API_KEY],
    ['PAYOS_CHECKSUM_KEY', env.PAYOS_CHECKSUM_KEY],
  ];
  for (const [name, value] of credentials)
    if (!value || /^(replace_me|placeholder|<)/i.test(value)) issues.push(name);

  try {
    const url = new URL(env.PAYOS_BASE_URL ?? '');
    if (url.protocol !== 'https:' || url.username || url.password) issues.push('PAYOS_BASE_URL');
  } catch {
    issues.push('PAYOS_BASE_URL');
  }
  for (const [name, value] of [
    ['PAYMENT_RETURN_URL', env.PAYMENT_RETURN_URL],
    ['PAYMENT_CANCEL_URL', env.PAYMENT_CANCEL_URL],
  ] as const) {
    try {
      const url = new URL(value ?? '');
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.hostname.endsWith('.invalid')
      )
        issues.push(name);
    } catch {
      issues.push(name);
    }
  }
  if (env.LIVE_READ_ONLY_CONSENT !== true) issues.push('LIVE_READ_ONLY_CONSENT');
  if (
    !env.SUMISTORE_PARTNER_API_KEY ||
    /^(replace_me|placeholder|<)/i.test(env.SUMISTORE_PARTNER_API_KEY)
  )
    issues.push('SUMISTORE_PARTNER_API_KEY');
  if (
    env.SUMISTORE_BASE_URL &&
    env.SUMISTORE_BASE_URL.replace(/\/$/, '') !== 'https://sumistore.me'
  )
    issues.push('SUMISTORE_BASE_URL');
  return [...new Set(issues)];
}

export function createPaymentRuntime(
  pool: Pool,
  env: PaymentRuntimeEnv,
  options: {
    channel: 'TELEGRAM_QR' | 'WEBSITE';
    ownsWalletPayments?: boolean;
    customer: CustomerRepositoryOptions;
    supplierRegistry?: SupplierRegistryType;
  },
) {
  let purchaseInputKeys: ReturnType<typeof loadFulfillmentKeyring> | undefined;
  try {
    if (env.FULFILLMENT_ENCRYPTION_KEY_BASE64 || env.FULFILLMENT_KEYRING_FILE)
      purchaseInputKeys = loadFulfillmentKeyring(env);
  } catch {
    // Only CanBoSo variants requiring inputs fail closed at checkout.
  }
  const commonBase = {
    ...options,
    botTestMode: env.BOT_TEST_MODE,
    testUserIds: env.BOT_TEST_USER_IDS.split(',').filter(Boolean),
    ttlSeconds: env.PAYMENT_LINK_TTL_SECONDS,
    purchaseRuntimeEnabled:
      env.PURCHASE_RUNTIME_MODE === undefined || env.PURCHASE_RUNTIME_MODE !== 'disabled',
    salesMaintenance: env.SALES_MAINTENANCE,
    canbosoPurchaseEnabled: env.CANBOSO_PURCHASE_ENABLED === true,
    nghienaiPurchaseEnabled: env.NGHIENAI_PURCHASE_ENABLED === true,
    lehaiPurchaseEnabled: env.LEHAI_PURCHASE_ENABLED === true,
    ...(purchaseInputKeys ? { purchaseInputKeys } : {}),
    walletTopupEnabled: env.WALLET_TOPUP_ENABLED === true,
    walletCheckoutEnabled: env.WALLET_CHECKOUT_ENABLED === true,
  };
  const supplierFundingPreflight =
    env.SUPPLIER_BALANCE_PREFLIGHT_ENABLED === true
      ? createSupplierFundingPreflight(
          options.supplierRegistry ?? createSupplierFundingRegistry(env),
          {
            log: (fields) => console.info(JSON.stringify({ service: 'payments', ...fields })),
          },
        )
      : undefined;
  if (env.PAYMENT_RUNTIME_MODE === 'test' && options.channel === 'WEBSITE')
    return {
      engine: new PaymentEngine(pool, new DisabledQrPayosPort(), {
        ...commonBase,
        enabled: false,
        mode: 'LIVE',
        testMode: false,
      }),
      reason: 'PAYMENT_TEST_CHANNEL_UNSUPPORTED',
    };
  if (env.PAYMENT_RUNTIME_MODE === 'test')
    return {
      engine: new PaymentEngine(pool, new SyntheticQrProvider(), {
        ...commonBase,
        enabled: true,
        mode: 'TEST',
        testMode: true,
        ...(supplierFundingPreflight ? { supplierFundingPreflight } : {}),
      }),
      reason: null,
    };
  let reason = 'PAYMENT_DISABLED';
  if (env.PAYMENT_RUNTIME_MODE === 'live') {
    const issues = livePaymentConfigurationIssues(env);
    if (issues.length)
      return {
        engine: new PaymentEngine(pool, new DisabledQrPayosPort(), {
          ...commonBase,
          enabled: false,
          mode: 'LIVE',
          testMode: false,
        }),
        reason: 'PAYMENT_CONFIGURATION_UNAVAILABLE',
        missing: issues,
      };
    try {
      const provider = new LiveQrPayosAdapter(
        liveSdk({
          clientId: env.PAYOS_CLIENT_ID!,
          apiKey: env.PAYOS_API_KEY!,
          checksumKey: env.PAYOS_CHECKSUM_KEY!,
          baseURL: env.PAYOS_BASE_URL,
          timeoutMs: env.PAYOS_REQUEST_TIMEOUT_MS,
          maxRetries: env.PAYOS_MAX_RETRIES,
        }),
        { timeoutMs: env.PAYOS_REQUEST_TIMEOUT_MS, maxRetries: env.PAYOS_MAX_RETRIES },
      );
      return {
        engine: new PaymentEngine(pool, provider, {
          ...commonBase,
          supplierPreflight: createStockPreflight(pool, options.customer, {
            LIVE_READ_ONLY_CONSENT: env.LIVE_READ_ONLY_CONSENT,
            SUMISTORE_PARTNER_API_KEY: env.SUMISTORE_PARTNER_API_KEY,
            SUMISTORE_BASE_URL: env.SUMISTORE_BASE_URL,
            SUMISTORE_REQUEST_TIMEOUT_MS: env.SUMISTORE_REQUEST_TIMEOUT_MS,
            SUMISTORE_MAX_RETRIES: env.SUMISTORE_MAX_RETRIES,
            SUMISTORE_MIN_INTERVAL_MS: env.SUMISTORE_MIN_INTERVAL_MS,
          }),
          ...(supplierFundingPreflight ? { supplierFundingPreflight } : {}),
          enabled: true,
          mode: 'LIVE',
          testMode: false,
          ...(env.PAYMENT_RETURN_URL ? { returnUrl: env.PAYMENT_RETURN_URL } : {}),
          ...(env.PAYMENT_CANCEL_URL ? { cancelUrl: env.PAYMENT_CANCEL_URL } : {}),
        }),
        reason: null,
      };
    } catch {
      reason = 'PAYMENT_CONFIGURATION_UNAVAILABLE';
    }
  }
  return {
    engine: new PaymentEngine(pool, new DisabledQrPayosPort(), {
      ...commonBase,
      enabled: false,
      mode: 'LIVE',
      testMode: false,
    }),
    reason,
  };
}
