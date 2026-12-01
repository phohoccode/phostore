import { createHash } from 'node:crypto';

export const PLATFORM_POLICY = 'PLATFORM_COMPLIANCE_BLOCKED' as const;
export const PAYOS_SDK_VERSION = '2.0.5' as const;

/** Stable across API/checksum key rotation; identifies the configured payOS channel. */
export const payosMerchantFingerprint = (baseURL: string, clientId: string) =>
  createHash('sha256')
    .update(`payos-channel:v1:${new URL(baseURL).origin}:${clientId}`)
    .digest('hex');

// Banks can prepend a routing reference (e.g. "CS31LXTMV75 ") to the
// merchant's description. Only accept a separate prefix and the exact order text.
export function payosDescriptionMatches(actual: string, requested: string) {
  if (actual === requested) return true;
  const suffix = ` ${requested}`;
  return actual.endsWith(suffix) && /^[A-Za-z0-9]{1,32}$/.test(actual.slice(0, -suffix.length));
}

export type PayosFailureCategory =
  | 'PROVIDER_BUSINESS_REJECTED'
  | 'PROVIDER_HTTP_ERROR'
  | 'PROVIDER_NETWORK_ERROR'
  | 'PROVIDER_TIMEOUT'
  | 'PROVIDER_TLS_ERROR'
  | 'PROVIDER_MALFORMED_RESPONSE'
  | 'PROVIDER_SDK_ERROR'
  | 'PROVIDER_CONFIG_ERROR'
  | 'PROVIDER_OUTCOME_UNKNOWN';

export type PayosOperation =
  | 'create_payment_link'
  | 'lookup_payment_link'
  | 'cancel_payment_link'
  | 'verify_webhook';

export type PayosDiagnostics = {
  failureCategory: PayosFailureCategory;
  providerCode: string | null;
  providerDescSafe: string | null;
  httpStatus: number | null;
  networkCauseCode: string | null;
  phase: 'validation' | 'request' | 'response';
  outcome: 'rejected' | 'failed' | 'unknown';
  reconciliationNeeded: boolean;
  isOutcomeAmbiguous: boolean;
  sdkErrorName: string | null;
};

/** Public-safe provider text. It intentionally drops URLs, credentials and PII. */
export function safeProviderDescription(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .split('')
    .map((character) =>
      character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127 ? ' ' : character,
    )
    .join('')
    .replace(/https?:\/\/\S+/gi, '[redacted-url]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, '[redacted-token]')
    .replace(
      /\b(?:api[-_]?key|client[-_]?id|checksum[-_]?key|authorization|cookie|token|secret|password)\s*[:=]\s*\S+/gi,
      '[redacted-secret]',
    )
    .replace(/\b(?:www\.)?[a-z0-9-]+\.(?:com|vn|net|org)(?:\/\S*)?/gi, '[redacted-url]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/\b\d{7,}\b/g, '[redacted-number]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
  return cleaned || null;
}

const safeProviderCode = (value: unknown): string | null =>
  typeof value === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(value) ? value : null;
const safeHttpStatus = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 100 && value <= 599
    ? value
    : null;
const readErrorField = (error: unknown, field: string): unknown =>
  error && typeof error === 'object' ? (error as Record<string, unknown>)[field] : undefined;

function causeCode(error: unknown): string | null {
  const direct = safeProviderCode(readErrorField(error, 'code'));
  if (
    direct &&
    /^(?:ETIMEDOUT|ESOCKETTIMEDOUT|ECONNRESET|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ABORT_ERR|ERR_TLS_[A-Z0-9_]+|SELF_SIGNED_CERT_IN_CHAIN)$/i.test(
      direct,
    )
  )
    return direct.toUpperCase();
  const cause = readErrorField(error, 'cause');
  const nested = safeProviderCode(readErrorField(cause, 'code'));
  if (
    nested &&
    /^(?:ETIMEDOUT|ESOCKETTIMEDOUT|ECONNRESET|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ABORT_ERR|ERR_TLS_[A-Z0-9_]+|SELF_SIGNED_CERT_IN_CHAIN)$/i.test(
      nested,
    )
  )
    return nested.toUpperCase();
  const message = readErrorField(error, 'message');
  if (typeof message === 'string') {
    const match = message.match(
      /\b(ETIMEDOUT|ESOCKETTIMEDOUT|ECONNRESET|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ABORT_ERR|ERR_TLS_[A-Z0-9_]+|SELF_SIGNED_CERT_IN_CHAIN)\b/i,
    );
    if (match?.[1]) return match[1].toUpperCase();
  }
  return null;
}

function isTlsFailure(name: string | null, code: string | null, message: string): boolean {
  return Boolean(
    (name && /tls|certificate|ssl/i.test(name)) ||
      (code && /TLS|SSL|CERT|X509|UNABLE_TO_VERIFY|SELF_SIGNED|ERR_TLS/i.test(code)) ||
      /tls|certificate|self-signed|unable to verify/i.test(message),
  );
}

/** Extract allowlisted SDK fields without retaining the exception or its cause. */
export function classifyPayosError(
  error: unknown,
  operation: PayosOperation,
  phase: PayosDiagnostics['phase'] = 'request',
): PayosDiagnostics {
  const name =
    typeof readErrorField(error, 'name') === 'string'
      ? String(readErrorField(error, 'name'))
      : null;
  const status = safeHttpStatus(readErrorField(error, 'status'));
  const providerCode = safeProviderCode(readErrorField(error, 'code'));
  const providerDescSafe = safeProviderDescription(readErrorField(error, 'desc'));
  const networkCauseCode = causeCode(error);
  const codeForNetwork = networkCauseCode;
  const message =
    typeof readErrorField(error, 'message') === 'string'
      ? String(readErrorField(error, 'message'))
      : '';
  const timeout = Boolean(
    (name && /timeout/i.test(name)) ||
      (codeForNetwork && /TIMEOUT|ETIMEDOUT|ESOCKETTIMEDOUT/i.test(codeForNetwork)) ||
      /timed out|timeout/i.test(message),
  );
  let failureCategory: PayosFailureCategory;
  let outcome: PayosDiagnostics['outcome'];
  let isOutcomeAmbiguous: boolean;
  if (status !== null && status >= 400) {
    failureCategory = 'PROVIDER_HTTP_ERROR';
    isOutcomeAmbiguous = operation === 'create_payment_link';
    outcome = isOutcomeAmbiguous ? 'unknown' : 'failed';
  } else if (providerCode && providerCode !== '00') {
    failureCategory = 'PROVIDER_BUSINESS_REJECTED';
    isOutcomeAmbiguous = false;
    outcome = 'rejected';
  } else if (providerCode === '00') {
    failureCategory = 'PROVIDER_MALFORMED_RESPONSE';
    isOutcomeAmbiguous = operation === 'create_payment_link';
    outcome = isOutcomeAmbiguous ? 'unknown' : 'failed';
  } else if (isTlsFailure(name, codeForNetwork, message)) {
    failureCategory = 'PROVIDER_TLS_ERROR';
    isOutcomeAmbiguous = operation === 'create_payment_link';
    outcome = isOutcomeAmbiguous ? 'unknown' : 'failed';
  } else if (timeout) {
    failureCategory = 'PROVIDER_TIMEOUT';
    isOutcomeAmbiguous = operation === 'create_payment_link';
    outcome = isOutcomeAmbiguous ? 'unknown' : 'failed';
  } else if (codeForNetwork || (name && /connection|network|abort|fetch|dns|socket/i.test(name))) {
    failureCategory = 'PROVIDER_NETWORK_ERROR';
    isOutcomeAmbiguous = operation === 'create_payment_link';
    outcome = isOutcomeAmbiguous ? 'unknown' : 'failed';
  } else {
    failureCategory = 'PROVIDER_SDK_ERROR';
    isOutcomeAmbiguous = operation === 'create_payment_link';
    outcome = isOutcomeAmbiguous ? 'unknown' : 'failed';
  }
  return {
    failureCategory,
    providerCode,
    providerDescSafe,
    httpStatus: status,
    networkCauseCode,
    phase,
    outcome,
    reconciliationNeeded: isOutcomeAmbiguous,
    isOutcomeAmbiguous,
    sdkErrorName: name && /^[A-Za-z0-9._-]{1,80}$/.test(name) ? name : null,
  };
}

export function malformedResponseDiagnostics(): PayosDiagnostics {
  return {
    failureCategory: 'PROVIDER_MALFORMED_RESPONSE',
    providerCode: null,
    providerDescSafe: null,
    httpStatus: null,
    networkCauseCode: null,
    phase: 'response',
    outcome: 'failed',
    reconciliationNeeded: false,
    isOutcomeAmbiguous: false,
    sdkErrorName: null,
  };
}

export class PayosCreateError extends Error {
  readonly diagnostics: PayosDiagnostics;
  constructor(
    readonly stage:
      | 'REQUEST_VALIDATION'
      | 'PROVIDER_REQUEST'
      | 'RESPONSE_VALIDATION'
      | 'RESPONSE_MISMATCH',
    diagnostics?: Partial<PayosDiagnostics>,
  ) {
    super(`PAYOS_CREATE_${stage}`);
    this.diagnostics = {
      failureCategory:
        diagnostics?.failureCategory ??
        (stage === 'REQUEST_VALIDATION'
          ? 'PROVIDER_CONFIG_ERROR'
          : stage === 'RESPONSE_VALIDATION' || stage === 'RESPONSE_MISMATCH'
            ? 'PROVIDER_MALFORMED_RESPONSE'
            : 'PROVIDER_OUTCOME_UNKNOWN'),
      providerCode: diagnostics?.providerCode ?? null,
      providerDescSafe: diagnostics?.providerDescSafe ?? null,
      httpStatus: diagnostics?.httpStatus ?? null,
      networkCauseCode: diagnostics?.networkCauseCode ?? null,
      phase: diagnostics?.phase ?? (stage === 'REQUEST_VALIDATION' ? 'validation' : 'request'),
      outcome: diagnostics?.outcome ?? (stage === 'REQUEST_VALIDATION' ? 'failed' : 'unknown'),
      reconciliationNeeded: diagnostics?.reconciliationNeeded ?? stage !== 'REQUEST_VALIDATION',
      isOutcomeAmbiguous: diagnostics?.isOutcomeAmbiguous ?? stage !== 'REQUEST_VALIDATION',
      sdkErrorName: diagnostics?.sdkErrorName ?? null,
    };
  }
}

export class PayosProviderError extends Error {
  constructor(
    readonly operation: PayosOperation,
    readonly diagnostics: PayosDiagnostics,
    publicCode?: string,
  ) {
    super(publicCode ?? `PAYOS_${operation.toUpperCase()}_${diagnostics.failureCategory}`);
  }
}

/** Sanitized diagnostics only; never retain the payload or the SDK exception. */
export class PayosWebhookVerificationError extends Error {
  constructor(
    readonly stage: 'PAYLOAD_VALIDATION' | 'SIGNATURE_VERIFICATION',
    readonly invalidFields: readonly string[] = [],
  ) {
    super(`PAYOS_WEBHOOK_${stage}_FAILED`);
  }
}
