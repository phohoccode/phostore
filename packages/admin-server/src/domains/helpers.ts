import { AdminServerApiError } from '../auth.js';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const safePathSegment = (value: string, label: string) => {
  if (!uuidPattern.test(value)) throw new AdminServerApiError(`INVALID_${label}`, 400, null);
  return value;
};

export const safeResolutionAction = (value: string) => {
  if (
    ![
      'REVIEW',
      'RECONCILE',
      'PENDING_CONFIRMATION',
      'REFUNDED',
      'REJECTED',
      'RECORD_MANUAL_REFUND',
    ].includes(value)
  )
    throw new AdminServerApiError('INVALID_RESOLUTION_ACTION', 400, null);
  return value;
};

export function queryString(
  values: Record<string, string | number | boolean | null | undefined>,
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== null) query.set(key, String(value));
  const text = query.toString();
  return text ? `?${text}` : '';
}
