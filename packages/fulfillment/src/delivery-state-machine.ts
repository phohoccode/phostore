import type { DeliveryResult } from './delivery.js';

export function deliveryOrderState(result: DeliveryResult, remaining: number) {
  if (result.kind === 'SENT') return remaining ? 'DELIVERING' : 'DELIVERED';
  return result.kind === 'UNCERTAIN' ? 'DELIVERY_UNCERTAIN' : 'DELIVERY_FAILED';
}

export function deliveryJobState(result: DeliveryResult, remaining: number, retry: boolean) {
  if (result.kind === 'SENT') return remaining ? 'QUEUED' : 'SUCCEEDED';
  // Ambiguous sends require reconciliation regardless of retry eligibility.
  if (result.kind === 'UNCERTAIN') return 'RECONCILING';
  return retry ? 'QUEUED' : 'FAILED';
}
