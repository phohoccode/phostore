import { SupplierError, type SupplierErrorCode } from '../core/supplier.errors.js';

export type CanbosoErrorCode =
  | 'NOT_CONFIGURED'
  | 'AUTH_FAILED'
  | 'INVALID_RESPONSE'
  | 'RATE_LIMITED'
  | 'UNAVAILABLE'
  | 'TIMEOUT_UNKNOWN'
  | 'NOT_SUPPORTED'
  | 'IDEMPOTENCY_CONFLICT'
  | 'INVALID_INPUT';

export class CanbosoError extends SupplierError {
  constructor(
    readonly canbosoCode: CanbosoErrorCode,
    message = `canboso_${canbosoCode.toLowerCase()}`,
    status = 0,
    retryAfterMs = 0,
  ) {
    const code: SupplierErrorCode =
      canbosoCode === 'NOT_CONFIGURED'
        ? 'authentication'
        : canbosoCode === 'AUTH_FAILED'
          ? 'authentication'
          : canbosoCode === 'RATE_LIMITED'
            ? 'rate_limited'
            : canbosoCode === 'TIMEOUT_UNKNOWN'
              ? 'timeout_unknown'
              : canbosoCode === 'NOT_SUPPORTED'
                ? 'unsupported'
                : canbosoCode === 'INVALID_INPUT' || canbosoCode === 'INVALID_RESPONSE'
                  ? 'invalid_input'
                  : canbosoCode === 'IDEMPOTENCY_CONFLICT'
                    ? 'reconciliation_required'
                    : 'unavailable';
    super('canboso', code, message, retryAfterMs, `CANBOSO_${canbosoCode}`);
    this.status = status;
  }
  readonly status: number;
}
