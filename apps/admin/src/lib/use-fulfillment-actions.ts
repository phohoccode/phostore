'use client';

import { useEffect, useRef, useState } from 'react';
import type { FulfillmentUiRow } from '@/types/dashboard-view';
import { useAdminAuth, useAdminDataProvider } from './auth-context';
import { useNotifications } from './notifications';
import { executeFulfillmentAction, type FulfillmentActionKind } from './fulfillment-actions';

export function useFulfillmentActions(options: {
  fulfillment: FulfillmentUiRow | null;
  isOpen: boolean;
  onUpdated?: (orderId: string, refreshDetail: boolean) => void | Promise<void>;
}) {
  const { fulfillment, isOpen, onUpdated } = options;
  const dataProvider = useAdminDataProvider();
  const { user, handleAuthError } = useAdminAuth();
  const notifications = useNotifications();
  const [actionLoading, setActionLoading] = useState<FulfillmentActionKind | null>(null);
  const [confirmAction, setConfirmAction] = useState<FulfillmentActionKind | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const pending = useRef(new Set<string>());
  const session = useRef(0);
  const mounted = useRef(false);
  const latestUpdated = useRef(onUpdated);
  latestUpdated.current = onUpdated;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    setActionLoading(null);
    setConfirmAction(null);
    setActionError(null);
    return () => {
      session.current += 1;
    };
  }, [fulfillment?.orderId, isOpen]);

  const runAction = async (kind: FulfillmentActionKind) => {
    if (!isOpen || !fulfillment || pending.current.has(fulfillment.orderId)) return;
    const id = fulfillment.orderId;
    const generation = session.current;
    const isCurrent = () => generation === session.current;
    pending.current.add(id);
    setActionLoading(kind);
    setActionError(null);
    try {
      const result = await executeFulfillmentAction({
        orderId: id,
        action: kind,
        userRole: user?.role,
        subject: fulfillment.detailLoading || fulfillment.detailError ? null : fulfillment,
        dataProvider,
        handleAuthError,
        onSuccess: async () => {
          if (isCurrent()) setConfirmAction(null);
          if (mounted.current) await latestUpdated.current?.(id, isCurrent());
        },
        onAfterRefresh: async () => {
          if (mounted.current) await latestUpdated.current?.(id, isCurrent());
        },
        onNotifySuccess: (key) => notifications.success(key),
        onNotifyError: (error, key) => notifications.error(error, key),
      });
      if (isCurrent() && !result.ok && result.message) setActionError(result.message);
    } finally {
      pending.current.delete(id);
      if (isCurrent()) setActionLoading(null);
    }
  };

  return { actionLoading, confirmAction, setConfirmAction, actionError, runAction };
}
