import { SupplierError, type SupplierId, type SupplierRegistry } from '@sumistore/sumistore';
import { PaymentError } from './payment-shared.js';

export const SUPPLIER_BALANCE_SUPPORT_URL = 'https://t.me/phohoccode';

export type SupplierFundingLine = Readonly<{
  supplierId: SupplierId | string;
  quantity: number;
  costVnd: number;
}>;

export type SupplierFundingLogger = (fields: Readonly<Record<string, unknown>>) => void;

export type SupplierFundingPreflightOptions = Readonly<{
  timeoutMs?: number;
  log?: SupplierFundingLogger;
}>;

function safeReason(error: unknown): string {
  if (error instanceof SupplierError) return `SUPPLIER_${error.code.toUpperCase()}`;
  if (error instanceof Error && error.name === 'AbortError') return 'SUPPLIER_TIMEOUT';
  if (error instanceof Error && /^SUPPLIER_[A-Z0-9_]+$/.test(error.message)) return error.message;
  return 'SUPPLIER_BALANCE_READ_FAILED';
}

function assertLine(line: SupplierFundingLine) {
  if (
    !line.supplierId ||
    !Number.isSafeInteger(line.quantity) ||
    line.quantity < 1 ||
    !Number.isSafeInteger(line.costVnd) ||
    line.costVnd < 0
  )
    throw new PaymentError('SUPPLIER_BALANCE_UNAVAILABLE', 503);
}

async function readBalance(
  registry: SupplierRegistry,
  supplierId: SupplierId | string,
  timeoutMs: number,
): Promise<{ balance: bigint; elapsedMs: number; reason: string }> {
  const startedAt = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const controller = new AbortController();
  try {
    const adapter = registry.require(supplierId);
    if (adapter.capabilities.operationalCurrency !== 'VND')
      throw new Error('SUPPLIER_CURRENCY_UNVERIFIED');
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('SUPPLIER_TIMEOUT'));
      }, timeoutMs);
    });
    const value = await Promise.race([adapter.getBalance(controller.signal), timeout]);
    if (!Number.isSafeInteger(value) || value < 0) throw new Error('SUPPLIER_INVALID_BALANCE');
    return {
      balance: BigInt(value),
      elapsedMs: Math.max(0, Math.round(performance.now() - startedAt)),
      reason: 'BALANCE_VERIFIED',
    };
  } catch (error) {
    throw Object.assign(new Error('SUPPLIER_BALANCE_UNAVAILABLE'), {
      reason: safeReason(error),
      elapsedMs: Math.max(0, Math.round(performance.now() - startedAt)),
    });
  } finally {
    if (timer) clearTimeout(timer);
    controller.abort();
  }
}

/**
 * Creates the single server-side funding rule used by quote and payment creation.
 * It never exposes balances or costs and treats every unreadable balance as unavailable.
 */
export function createSupplierFundingPreflight(
  registry: SupplierRegistry | undefined,
  options: SupplierFundingPreflightOptions = {},
) {
  const timeoutMs = options.timeoutMs ?? 10_000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30_000)
    throw new Error('INVALID_SUPPLIER_BALANCE_TIMEOUT');
  const log = options.log ?? ((fields) => console.info(JSON.stringify(fields)));

  return async (lines: readonly SupplierFundingLine[], requestId?: string): Promise<void> => {
    if (!registry) throw new PaymentError('SUPPLIER_BALANCE_UNAVAILABLE', 503);
    const totals = new Map<string, bigint>();
    for (const line of lines) {
      assertLine(line);
      const total = BigInt(line.costVnd) * BigInt(line.quantity);
      const current = totals.get(line.supplierId) ?? 0n;
      const next = current + total;
      if (next > BigInt(Number.MAX_SAFE_INTEGER))
        throw new PaymentError('AMOUNT_OUT_OF_RANGE', 422);
      totals.set(line.supplierId, next);
    }

    for (const [supplierId, totalCost] of totals) {
      let result: { balance: bigint; elapsedMs: number; reason: string };
      try {
        result = await readBalance(registry, supplierId, timeoutMs);
      } catch (error) {
        const elapsedMs =
          error && typeof error === 'object' && 'elapsedMs' in error
            ? Number((error as { elapsedMs?: unknown }).elapsedMs) || 0
            : 0;
        const reason =
          error && typeof error === 'object' && 'reason' in error
            ? String((error as { reason?: unknown }).reason)
            : 'SUPPLIER_BALANCE_READ_FAILED';
        log({
          event: 'supplier.balance.preflight',
          requestId,
          supplierId,
          status: 'UNAVAILABLE',
          elapsedMs,
          reason,
        });
        throw new PaymentError('SUPPLIER_BALANCE_UNAVAILABLE', 503);
      }
      const insufficient = result.balance < totalCost;
      log({
        event: 'supplier.balance.preflight',
        requestId,
        supplierId,
        status: insufficient ? 'INSUFFICIENT' : 'AVAILABLE',
        elapsedMs: result.elapsedMs,
        reason: insufficient ? 'BALANCE_BELOW_COST' : result.reason,
      });
      if (insufficient) throw new PaymentError('SUPPLIER_BALANCE_INSUFFICIENT', 409);
    }
  };
}
