import {
  AdminApiError,
  AdminAuthRequiredError,
  AdminConflictError,
  AdminSupplierConsentMissingError,
  AdminBackendUnavailableError,
} from './admin-errors';
import { catalogPublishReasonCodes } from './catalog-publish-message';
import {
  lookupActionSuccess,
  lookupFriendlyError,
  type AdminActionKey,
  type FeedbackKind,
} from './admin-feedback-messages';

export type { AdminActionKey, FeedbackKind };

export interface NormalizedAdminError {
  code: string;
  statusCode: number;
  requestId?: string;
  reasonCodes: string[];
  message: string;
  retryable: boolean;
  uncertain: boolean;
  retryAfterSeconds?: number;
}

export function normalizeApiError(
  error: unknown,
  statusCode?: number,
  requestId?: string,
): NormalizedAdminError {
  if (error instanceof AdminApiError) {
    return {
      code: error.sourceCode || error.code,
      statusCode: error.statusCode,
      requestId: error.requestId,
      reasonCodes: catalogPublishReasonCodes(error.reasonCodes),
      message: '',
      retryable: error.statusCode === 0 || error.statusCode >= 500 || error.statusCode === 429,
      uncertain: error.statusCode === 0 || error.statusCode >= 500,
      retryAfterSeconds: error.retryAfterSeconds,
    };
  }
  const object = error && typeof error === 'object' ? (error as Record<string, unknown>) : {};
  const domain =
    object.error && typeof object.error === 'object'
      ? (object.error as Record<string, unknown>)
      : object;
  const details =
    domain.details && typeof domain.details === 'object'
      ? (domain.details as Record<string, unknown>)
      : {};
  const timeout = object.name === 'TimeoutError';
  const network = statusCode === 0 || error instanceof TypeError || timeout;
  const status = statusCode ?? (typeof object.statusCode === 'number' ? object.statusCode : 0);
  const code =
    typeof domain.code === 'string'
      ? domain.code
      : typeof object.error === 'string'
        ? object.error
        : timeout
          ? 'TIMEOUT'
          : network
            ? 'NETWORK_ERROR'
            : object.name === 'AbortError'
              ? 'ABORTED'
              : 'UNKNOWN_ERROR';
  return {
    code,
    statusCode: status,
    requestId: typeof object.requestId === 'string' ? object.requestId : requestId,
    reasonCodes: catalogPublishReasonCodes(domain.reasonCodes ?? details.reasonCodes),
    message: '',
    retryable: network || status >= 500 || status === 429,
    uncertain: network || status >= 500,
    retryAfterSeconds:
      typeof domain.retryAfterSeconds === 'number' && Number.isFinite(domain.retryAfterSeconds)
        ? Math.max(0, Math.min(86400, Math.ceil(domain.retryAfterSeconds)))
        : undefined,
  };
}

/** Keep diagnostic codes/correlation on the error; UI text comes only from the allowlist. */
export function errorFromResponse(
  body: unknown,
  statusCode: number,
  requestId?: string,
): AdminApiError {
  const normalized = normalizeApiError(body, statusCode, requestId);
  const { code, reasonCodes } = normalized;
  const message = friendlyError(normalized);
  let error: AdminApiError;
  if (statusCode === 401 && !['INVALID_CREDENTIALS', 'ADMIN_ACCESS_DENIED'].includes(code))
    error = new AdminAuthRequiredError(normalized.requestId);
  else if (statusCode === 409) error = new AdminConflictError(code, message, normalized.requestId);
  else if (code === 'SUPPLIER_CONFIG_OR_CONSENT_MISSING')
    error = new AdminSupplierConsentMissingError(normalized.requestId);
  else if (
    statusCode === 0 ||
    [
      'BACKEND_UNAVAILABLE',
      'ADMIN_GATEWAY_ERROR',
      'ADMIN_NETWORK_ERROR',
      'ADMIN_DATA_UNAVAILABLE',
      'ADMIN_READ_FAILED',
    ].includes(code)
  )
    error = new AdminBackendUnavailableError(message);
  else
    error = new AdminApiError(
      message,
      statusCode >= 200 && statusCode < 300 ? 422 : statusCode,
      code,
      normalized.requestId,
      reasonCodes,
    );
  if (!(error instanceof AdminBackendUnavailableError)) error.code = code;
  error.sourceCode = code;
  error.statusCode = statusCode >= 200 && statusCode < 300 ? 422 : statusCode;
  error.reasonCodes = reasonCodes;
  error.retryAfterSeconds = normalized.retryAfterSeconds;
  error.requestId = normalized.requestId;
  return error;
}

export function friendlyError(error: unknown, action: AdminActionKey = 'generic'): string {
  return lookupFriendlyError(normalizeApiError(error), action);
}

export function actionSuccess(
  action: AdminActionKey,
  context?: string,
): { title: string; description?: string } {
  return lookupActionSuccess(action, context);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
