import { PayOS } from '@payos/node';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { measurePerformancePhase } from '@sumistore/config';
import {
  PLATFORM_POLICY,
  PayosCreateError,
  PayosProviderError,
  PayosWebhookVerificationError,
  classifyPayosError,
  malformedResponseDiagnostics,
  payosDescriptionMatches,
  payosMerchantFingerprint,
} from './payos-diagnostics.js';

export {
  PAYOS_SDK_VERSION,
  PLATFORM_POLICY,
  PayosCreateError,
  PayosProviderError,
  PayosWebhookVerificationError,
  classifyPayosError,
  payosDescriptionMatches,
  payosMerchantFingerprint,
  safeProviderDescription,
  type PayosDiagnostics,
  type PayosFailureCategory,
  type PayosOperation,
} from './payos-diagnostics.js';

export type PayosFact = {
  orderCode: number;
  linkId: string;
  reference: string;
  amount: number;
  /** Amount encoded in the remote link (GET exposes this even before capture). */
  linkAmount?: number;
  currency: string;
  status: 'PAID' | 'PENDING' | 'EXPIRED' | 'CANCELED' | 'PAYMENT_REVIEW';
  eventKey: string;
  description?: string;
  createdAt?: string;
  transactionCount?: number;
  /** Only set by the signature-enforcing LIVE transport. */
  signedMerchantFingerprint?: string;
};

export type CreateQrRequest = {
  orderCode: number;
  amount: number;
  description: string;
  returnUrl: string;
  cancelUrl: string;
  expiredAt: number;
};

export interface QrPayosPort {
  readonly mode: 'TEST' | 'LIVE';
  readonly merchantFingerprint?: string;
  create(input: CreateQrRequest): Promise<{
    orderCode: number;
    amount: number;
    paymentLinkId: string;
    description: string;
    qrCode: string;
    checkoutUrl: string;
  }>;
  get(orderCode: number): Promise<PayosFact>;
  cancel(orderCode: number): Promise<PayosFact>;
  verify(body: unknown): Promise<PayosFact>;
}

/**
 * Read-only provider used when payment processing is disabled. Keeping an
 * explicit port lets admin read routes report the real database state without
 * exposing a synthetic checkout implementation.
 */
export class DisabledQrPayosPort implements QrPayosPort {
  readonly mode = 'LIVE' as const;
  private unavailable(): never {
    throw new Error('PAYMENT_PROCESSING_DISABLED');
  }
  async create(_input: CreateQrRequest): Promise<never> {
    return this.unavailable();
  }
  async get(_orderCode: number): Promise<never> {
    return this.unavailable();
  }
  async cancel(_orderCode: number): Promise<never> {
    return this.unavailable();
  }
  async verify(_body: unknown): Promise<never> {
    return this.unavailable();
  }
}

const integer = z.number().int().safe().positive();
const testUrl = z
  .string()
  .url()
  .refine((v) => {
    const u = new URL(v);
    return (
      u.protocol === 'https:' && !u.username && !u.password && u.hostname === 'example.invalid'
    );
  });
const request = z
  .object({
    orderCode: integer,
    amount: integer,
    description: z.string().min(1).max(25),
    returnUrl: testUrl,
    cancelUrl: testUrl,
    expiredAt: integer,
  })
  .strict();
const link = z.object({
  orderCode: integer,
  amount: integer,
  currency: z.literal('VND'),
  paymentLinkId: z.string().min(1).max(128),
  description: z.string().min(1).max(25),
  qrCode: z.string().min(1).max(2048).startsWith('TEST_ONLY|'),
  checkoutUrl: testUrl,
});
const webhook = z.object({
  code: z.string().max(10),
  desc: z.string().max(1000),
  // Unsigned envelope metadata, not payment evidence. The SDK only verifies
  // `data` and `signature`; registration probes need not supply this boolean.
  success: z.unknown().optional(),
  signature: z.string().regex(/^[a-f0-9]{64}$/),
  data: z
    .object({
      orderCode: integer,
      amount: z.number().int().safe().nonnegative(),
      description: z.string().max(1000),
      accountNumber: z.string().max(100),
      reference: z.string().min(1).max(128),
      transactionDateTime: z.string().max(64),
      currency: z.string().max(10),
      paymentLinkId: z.string().min(1).max(128),
      code: z.string().max(10),
      desc: z.string().max(1000),
    })
    .passthrough(),
});
const webhookFields = new Set<string>([
  ...webhook.keyof().options,
  ...webhook.shape.data.keyof().options.map((field) => `data.${field}`),
]);

async function verifyWebhook(sdk: PayOS, body: unknown): Promise<PayosFact> {
  const parsed = webhook.safeParse(body);
  if (!parsed.success) {
    const invalidFields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))]
      .filter((field) => webhookFields.has(field))
      .sort();
    throw new PayosWebhookVerificationError('PAYLOAD_VALIDATION', invalidFields);
  }
  let data: Awaited<ReturnType<PayOS['webhooks']['verify']>>;
  try {
    data = await measurePerformancePhase('payosHttp', () =>
      sdk.webhooks.verify({ ...parsed.data, success: parsed.data.success === true }),
    );
  } catch {
    throw new PayosWebhookVerificationError('SIGNATURE_VERIFICATION');
  }
  return fact(
    {
      orderCode: data.orderCode,
      amount: data.amount,
      currency: data.currency,
      paymentLinkId: data.paymentLinkId,
      reference: data.reference,
      description: data.description,
    },
    data.code === '00' ? 'PAID' : 'PAYMENT_REVIEW',
  );
}

const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const remoteLink = z.object({
  id: z.string().min(1).max(128),
  orderCode: integer,
  amount: integer,
  amountPaid: z.number().int().safe().nonnegative(),
  amountRemaining: z.number().int().safe().nonnegative(),
  status: z.enum(['PENDING', 'CANCELLED', 'UNDERPAID', 'PAID', 'EXPIRED', 'PROCESSING', 'FAILED']),
  createdAt: z.string().max(128).optional(),
  description: z.string().min(1).max(100).optional(),
  transactions: z
    .array(
      z.object({
        reference: z.string().min(1).max(128),
        amount: z.number().int().safe().nonnegative(),
      }),
    )
    .max(1000),
});

function fact(
  data: {
    orderCode: number;
    amount: number;
    linkAmount?: number;
    currency: string;
    paymentLinkId: string;
    reference: string;
    description?: string;
    createdAt?: string;
    transactionCount?: number;
  },
  status: PayosFact['status'],
): PayosFact {
  return {
    orderCode: data.orderCode,
    amount: data.amount,
    ...(data.linkAmount === undefined ? {} : { linkAmount: data.linkAmount }),
    currency: data.currency,
    linkId: data.paymentLinkId,
    reference: data.reference,
    status,
    ...(data.description === undefined ? {} : { description: data.description }),
    ...(data.createdAt === undefined ? {} : { createdAt: data.createdAt }),
    ...(data.transactionCount === undefined ? {} : { transactionCount: data.transactionCount }),
    eventKey: digest([
      data.orderCode,
      data.paymentLinkId,
      data.reference,
      data.amount,
      data.currency,
      status,
    ]),
  };
}

function remoteLinkFact(r: z.infer<typeof remoteLink>): PayosFact {
  const status: PayosFact['status'] =
    r.status === 'PAID'
      ? r.transactions.length === 1 && r.transactions[0]!.amount === r.amountPaid
        ? 'PAID'
        : 'PAYMENT_REVIEW'
      : r.status === 'CANCELLED'
        ? r.amountPaid === 0 && r.transactions.length === 0
          ? 'CANCELED'
          : 'PAYMENT_REVIEW'
        : r.status === 'EXPIRED'
          ? r.amountPaid === 0 && r.transactions.length === 0
            ? 'EXPIRED'
            : 'PAYMENT_REVIEW'
          : r.status === 'PENDING'
            ? 'PENDING'
            : 'PAYMENT_REVIEW';
  return fact(
    {
      orderCode: r.orderCode,
      amount: r.amountPaid,
      linkAmount: r.amount,
      currency: 'VND',
      paymentLinkId: r.id,
      reference:
        r.transactions.length === 1
          ? r.transactions[0]!.reference
          : `status:${r.id}:${r.amountPaid}`,
      ...(r.createdAt === undefined ? {} : { createdAt: r.createdAt }),
      transactionCount: r.transactions.length,
    },
    status,
  );
}

/** All SDK requests go to an explicitly injected test transport. No production fetch exists here. */
export function testSdk(fetchImpl: typeof fetch, checksumKey = 'p04-test-checksum-not-a-secret') {
  return new PayOS({
    clientId: 'P04_TEST',
    apiKey: 'P04_TEST',
    checksumKey,
    baseURL: 'https://example.invalid',
    fetch: fetchImpl,
    maxRetries: 0,
    timeout: 3000,
    logLevel: 'off',
  });
}

export class SdkQrTestAdapter implements QrPayosPort {
  readonly mode = 'TEST' as const;
  constructor(
    private readonly sdk: PayOS,
    private readonly gate: { testMode: boolean; liveEnabled: boolean },
  ) {
    if (!gate.testMode || gate.liveEnabled || sdk.baseURL !== 'https://example.invalid')
      throw new Error(PLATFORM_POLICY);
  }
  async create(input: CreateQrRequest) {
    const req = request.parse(input);
    const result = link.parse(
      await this.sdk.paymentRequests.create(req, { maxRetries: 0, timeout: 3000 }),
    );
    if (
      result.orderCode !== req.orderCode ||
      result.amount !== req.amount ||
      result.description !== req.description
    )
      throw new Error('PAYOS_RESPONSE_MISMATCH');
    return result;
  }
  async get(orderCode: number): Promise<PayosFact> {
    integer.parse(orderCode);
    const r = remoteLink.parse(
      await this.sdk.paymentRequests.get(orderCode, { maxRetries: 0, timeout: 3000 }),
    );
    if (r.orderCode !== orderCode) throw new Error('PAYOS_STATUS_INVALID');
    return remoteLinkFact(r);
  }
  async cancel(orderCode: number): Promise<PayosFact> {
    integer.parse(orderCode);
    const r = await this.sdk.paymentRequests.cancel(orderCode, 'P04 TEST', {
      maxRetries: 0,
      timeout: 3000,
    });
    if (r.orderCode !== orderCode) throw new Error('PAYOS_STATUS_INVALID');
    return this.get(orderCode);
  }
  async verify(body: unknown): Promise<PayosFact> {
    return verifyWebhook(this.sdk, body);
  }
}

const liveUrl = z
  .string()
  .url()
  .superRefine((value, ctx) => {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password)
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'LIVE_URL_MUST_BE_HTTPS_ORIGIN' });
  });
const liveRequest = z
  .object({
    orderCode: integer,
    amount: integer,
    description: z.string().min(1).max(25),
    returnUrl: liveUrl,
    cancelUrl: liveUrl,
    expiredAt: integer,
  })
  .strict();
const liveLink = z.object({
  orderCode: integer,
  amount: integer,
  currency: z.literal('VND'),
  paymentLinkId: z.string().min(1).max(128),
  // The 25-character limit applies to the request, before the bank adds its prefix.
  description: z.string().min(1).max(100),
  status: z.literal('PENDING'),
  checkoutUrl: liveUrl,
  qrCode: z
    .string()
    .min(1)
    .max(2048)
    .refine((value) => !/TEST_ONLY|MOCK_NOT_A_PAYMENT/i.test(value)),
  expiredAt: z.number().int().positive().optional(),
});

/** Production payOS adapter. It never downgrades to the synthetic provider. */
export class LiveQrPayosAdapter implements QrPayosPort {
  readonly mode = 'LIVE' as const;
  readonly merchantFingerprint: string;
  constructor(
    private readonly sdk: PayOS,
    private readonly limits: { timeoutMs: number; maxRetries: number },
  ) {
    if (!Number.isInteger(limits.timeoutMs) || limits.timeoutMs < 1 || limits.timeoutMs > 15000)
      throw new Error('PAYOS_TIMEOUT_OUT_OF_RANGE');
    if (
      !sdk.clientId ||
      !sdk.apiKey ||
      !sdk.checksumKey ||
      sdk.baseURL === 'https://example.invalid'
    )
      throw new Error('PAYOS_LIVE_CREDENTIALS_REQUIRED');
    this.merchantFingerprint = payosMerchantFingerprint(sdk.baseURL, sdk.clientId);
  }
  async create(input: CreateQrRequest) {
    const parsed = liveRequest.safeParse(input);
    if (!parsed.success)
      throw new PayosCreateError('REQUEST_VALIDATION', {
        failureCategory: 'PROVIDER_CONFIG_ERROR',
        phase: 'validation',
        outcome: 'failed',
        reconciliationNeeded: false,
        isOutcomeAmbiguous: false,
      });
    const req = parsed.data;
    let response: unknown;
    try {
      response = await measurePerformancePhase('payosHttp', () =>
        this.sdk.paymentRequests.create(req, {
          maxRetries: 0,
          timeout: this.limits.timeoutMs,
        }),
      );
    } catch (error) {
      const diagnostics = classifyPayosError(error, 'create_payment_link', 'request');
      throw new PayosCreateError('PROVIDER_REQUEST', {
        ...diagnostics,
        // Duration is emitted by the payment boundary; keep the adapter error
        // limited to allowlisted diagnostics and never retain the SDK error.
        phase: 'request',
      });
    }
    const validated = liveLink.safeParse(response);
    if (!validated.success)
      throw new PayosCreateError('RESPONSE_VALIDATION', {
        failureCategory: 'PROVIDER_MALFORMED_RESPONSE',
        phase: 'response',
        outcome: 'unknown',
        reconciliationNeeded: true,
        isOutcomeAmbiguous: true,
      });
    const result = validated.data;
    if (
      result.orderCode !== req.orderCode ||
      result.amount !== req.amount ||
      !payosDescriptionMatches(result.description, req.description)
    )
      throw new PayosCreateError('RESPONSE_MISMATCH', {
        failureCategory: 'PROVIDER_MALFORMED_RESPONSE',
        phase: 'response',
        outcome: 'unknown',
        reconciliationNeeded: true,
        isOutcomeAmbiguous: true,
      });
    return result;
  }
  async get(orderCode: number): Promise<PayosFact> {
    integer.parse(orderCode);
    let response: unknown;
    try {
      response = await measurePerformancePhase('payosHttp', () =>
        this.sdk.paymentRequests.get(orderCode, {
          // PaymentEngine owns the bounded GET/backoff budget across processes.
          maxRetries: 0,
          timeout: this.limits.timeoutMs,
        }),
      );
    } catch (error) {
      throw new PayosProviderError(
        'lookup_payment_link',
        classifyPayosError(error, 'lookup_payment_link'),
      );
    }
    const parsed = remoteLink.safeParse(response);
    if (!parsed.success)
      throw new PayosProviderError('lookup_payment_link', malformedResponseDiagnostics());
    const r = parsed.data;
    if (r.orderCode !== orderCode)
      throw new PayosProviderError(
        'lookup_payment_link',
        malformedResponseDiagnostics(),
        'PAYOS_STATUS_INVALID',
      );
    return {
      ...remoteLinkFact(r),
      ...(signatureEnforcingSdks.has(this.sdk)
        ? { signedMerchantFingerprint: this.merchantFingerprint }
        : {}),
      ...(r.description === undefined ? {} : { description: r.description }),
    };
  }
  async cancel(orderCode: number): Promise<PayosFact> {
    integer.parse(orderCode);
    let response: unknown;
    try {
      response = await measurePerformancePhase('payosHttp', () =>
        this.sdk.paymentRequests.cancel(orderCode, 'Customer cancellation', {
          maxRetries: 0,
          timeout: this.limits.timeoutMs,
        }),
      );
    } catch (error) {
      throw new PayosProviderError(
        'cancel_payment_link',
        classifyPayosError(error, 'cancel_payment_link'),
      );
    }
    const r = response as { orderCode?: unknown };
    if (r.orderCode !== orderCode)
      throw new PayosProviderError(
        'cancel_payment_link',
        malformedResponseDiagnostics(),
        'PAYOS_STATUS_INVALID',
      );
    return this.get(orderCode);
  }
  async verify(body: unknown): Promise<PayosFact> {
    return verifyWebhook(this.sdk, body);
  }
}

const signatureEnforcingSdks = new WeakSet<PayOS>();
export function liveSdk(input: {
  clientId: string;
  apiKey: string;
  checksumKey: string;
  baseURL: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxRetries?: number;
}) {
  if (!input.clientId || !input.apiKey || !input.checksumKey)
    throw new Error('PAYOS_LIVE_CREDENTIALS_REQUIRED');
  const parsed = new URL(input.baseURL);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password)
    throw new Error('PAYOS_BASE_URL_INVALID');
  const sdk: PayOS = new PayOS({
    clientId: input.clientId,
    apiKey: input.apiKey,
    checksumKey: input.checksumKey,
    baseURL: parsed.origin,
    // SDK 2.0.5 checks a signature only when present. Require one for successful
    // live responses, including GET, before allowing the SDK to expose data.
    fetch: async (url, init) => {
      const response = await (input.fetchImpl ?? fetch)(url, init);
      if (response.ok) {
        const envelope = await response.clone().json();
        if (envelope?.code === '00' && envelope.data) {
          if (
            typeof envelope.signature !== 'string' ||
            envelope.signature !==
              (await sdk.crypto.createSignatureFromObj(envelope.data, sdk.checksumKey))
          )
            throw new Error('PAYOS_RESPONSE_SIGNATURE_INVALID');
        }
      }
      return response;
    },
    maxRetries: input.maxRetries ?? 0,
    timeout: input.timeoutMs ?? 10000,
    logLevel: 'off',
  });
  signatureEnforcingSdks.add(sdk);
  return sdk;
}

/** Explicit synthetic provider. Never selected as fallback after a live integration failure. */
export class SyntheticQrProvider implements QrPayosPort {
  readonly mode = 'TEST' as const;
  readonly merchantFingerprint = createHash('sha256')
    .update('sumistore-test-merchant:v1')
    .digest('hex');
  private readonly links = new Map<
    number,
    { amount: number; id: string; state: PayosFact['status'] }
  >();
  async create(input: CreateQrRequest) {
    request.parse(input);
    if (this.links.has(input.orderCode)) throw new Error('DUPLICATE_TEST_CREATE');
    const id = `test-${input.orderCode}`;
    this.links.set(input.orderCode, { amount: input.amount, id, state: 'PENDING' });
    return {
      orderCode: input.orderCode,
      amount: input.amount,
      paymentLinkId: id,
      description: input.description,
      qrCode: `TEST_ONLY|NOT_A_BANK_PAYMENT|${input.orderCode}|${input.amount}`,
      checkoutUrl: `https://example.invalid/test/${input.orderCode}`,
    };
  }
  async get(orderCode: number) {
    const v = this.links.get(orderCode);
    return fact(
      {
        orderCode,
        amount: v?.state === 'PAID' ? v.amount : 0,
        currency: 'VND',
        paymentLinkId: v?.id ?? `test-${orderCode}`,
        reference: `test-tx-${orderCode}`,
      },
      v?.state ?? 'PAYMENT_REVIEW',
    );
  }
  async cancel(orderCode: number) {
    const v = this.links.get(orderCode);
    if (v && v.state === 'PENDING') v.state = 'CANCELED';
    return this.get(orderCode);
  }
  async verify(_body: unknown): Promise<PayosFact> {
    throw new Error('SYNTHETIC_PROVIDER_CANNOT_VERIFY_WEBHOOK');
  }
}
