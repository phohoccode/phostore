'use client';

import React from 'react';
import type { FulfillmentAllowedActions } from '@sumistore/contracts';
import type { FulfillmentDataProvider } from './admin-data/fulfillment';
import { friendlyError } from './admin-feedback';

export type FulfillmentActionKind = 'retry-delivery' | 'manual-review';

export interface FulfillmentActionSubject {
  allowedActions?: FulfillmentAllowedActions | null;
  canRetryDelivery?: boolean;
}

export interface FulfillmentActionAvailability {
  canRetryDelivery: boolean;
  canManualReview: boolean;
}

/**
 * Canonical client action gate. Only reflects server-computed capability flags
 * combined with Owner role; never invents duplicate local eligibility rules.
 */
export function getFulfillmentActionAvailability(
  subject: FulfillmentActionSubject | null | undefined,
  userRole: string | null | undefined,
): FulfillmentActionAvailability {
  if (!subject || userRole !== 'OWNER') {
    return { canRetryDelivery: false, canManualReview: false };
  }
  if (subject.allowedActions) {
    return {
      canRetryDelivery: Boolean(subject.allowedActions.canRetryDelivery),
      canManualReview: Boolean(subject.allowedActions.canManualReview),
    };
  }
  return {
    canRetryDelivery: Boolean(subject.canRetryDelivery),
    canManualReview: false,
  };
}

export interface ExecuteFulfillmentActionOptions {
  orderId: string;
  action: FulfillmentActionKind;
  userRole: string | null | undefined;
  subject: FulfillmentActionSubject | null | undefined;
  dataProvider: Pick<FulfillmentDataProvider, 'manualReviewFulfillment' | 'retryFulfillmentDelivery'>;
  handleAuthError: (err: unknown) => boolean;
  onSuccess: () => void | Promise<void>;
  onAfterRefresh?: () => Promise<void>;
  onNotifySuccess: (actionKey: 'retryDelivery' | 'manualReview') => void;
  onNotifyError: (err: unknown, actionKey: 'retryDelivery' | 'manualReview') => void;
}

export type FulfillmentActionResult =
  | { ok: true }
  | { ok: false; reason: 'NOT_ALLOWED' | 'AUTH_REDIRECT' | 'ERROR'; message?: string };

/**
 * Shared mutation executor for Fulfillment retry-delivery and manual-review.
 * Used by FulfillmentDetailDrawer and any authorized quick-action consumer.
 */
export async function executeFulfillmentAction(
  opts: ExecuteFulfillmentActionOptions,
): Promise<FulfillmentActionResult> {
  const availability = getFulfillmentActionAvailability(opts.subject, opts.userRole);
  if (opts.action === 'retry-delivery' && !availability.canRetryDelivery) {
    return { ok: false, reason: 'NOT_ALLOWED', message: 'Đơn hàng chưa đủ điều kiện an toàn để thử giao lại.' };
  }
  if (opts.action === 'manual-review' && !availability.canManualReview) {
    return { ok: false, reason: 'NOT_ALLOWED', message: 'Đơn hàng không ở trạng thái cần chuyển đối soát thủ công.' };
  }

  const notifyKey = opts.action === 'retry-delivery' ? 'retryDelivery' : 'manualReview';
  try {
    if (opts.action === 'retry-delivery') {
      await opts.dataProvider.retryFulfillmentDelivery(opts.orderId);
    } else {
      await opts.dataProvider.manualReviewFulfillment(opts.orderId);
    }
    opts.onNotifySuccess(notifyKey);
    await opts.onSuccess();
    return { ok: true };
  } catch (err: unknown) {
    if (opts.handleAuthError(err)) {
      return { ok: false, reason: 'AUTH_REDIRECT' };
    }
    opts.onNotifyError(err, notifyKey);
    if (opts.onAfterRefresh) {
      await opts.onAfterRefresh().catch(() => undefined);
    }
    return { ok: false, reason: 'ERROR', message: friendlyError(err, notifyKey) };
  }
}

