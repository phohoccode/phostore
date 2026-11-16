import { SupplierError, type SupplierErrorCode } from '../core/supplier.errors.js';
import { z } from 'zod';

export const canbosoErrorResponseSchema = z.object({
  success: z.literal(false).optional(),
  code: z.string().max(100).optional(),
  lang: z.string().max(16).optional(),
  message: z.string().max(10000).optional(),
});
export type CanBoSoRawErrorResponse = z.infer<typeof canbosoErrorResponseSchema>;
export function safeCanbosoErrorCode(body: unknown): string | undefined {
  const p = canbosoErrorResponseSchema.safeParse(body);
  return p.success &&
    [
      'INVALID_FILTER',
      'INVALID_ORDER_CODE',
      'ORDER_NOT_FOUND',
      'ORDER_HISTORY_UNAVAILABLE',
      'RATE_LIMITED',
    ].includes(p.data.code ?? '')
    ? p.data.code
    : undefined;
}

export type CanbosoErrorCode =
  | 'NOT_CONFIGURED'
  | 'AUTH_FAILED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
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
    readonly documentedCode?: string,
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
                : canbosoCode === 'FORBIDDEN'
                  ? 'authentication'
                  : canbosoCode === 'NOT_FOUND' || canbosoCode === 'CONFLICT'
                    ? 'invalid_input'
                    : canbosoCode === 'INVALID_INPUT' || canbosoCode === 'INVALID_RESPONSE'
                      ? 'invalid_input'
                      : canbosoCode === 'IDEMPOTENCY_CONFLICT'
                        ? 'reconciliation_required'
                        : 'unavailable';
    super('canboso', code, message, retryAfterMs, `CANBOSO_${canbosoCode}`);
    this.status = status;
  }
  readonly status: number;
  get retryable(): boolean {
    return (
      this.canbosoCode === 'RATE_LIMITED' ||
      (this.canbosoCode === 'UNAVAILABLE' && (this.status >= 500 || this.status === 0)) ||
      this.canbosoCode === 'TIMEOUT_UNKNOWN'
    );
  }
}
