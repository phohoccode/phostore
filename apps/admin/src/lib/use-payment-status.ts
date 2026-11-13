'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import {
  fetchCheckoutStatus,
  type PaymentView,
  type PaymentStatus,
  formatCheckoutError,
} from './checkout-client';

interface UsePaymentStatusOptions {
  intervalMs?: number;
  enabled?: boolean;
}

interface UsePaymentStatusResult {
  payment: PaymentView | null;
  status: PaymentStatus | null;
  isLoading: boolean;
  isPolling: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  refresh: () => Promise<void>;
}

const TERMINAL_STATUSES: PaymentStatus[] = [
  'PAID',
  'EXPIRED',
  'CANCELED',
  'FAILED',
  'PAYMENT_REVIEW',
];

export function usePaymentStatus(
  token: string,
  options: UsePaymentStatusOptions = {},
): UsePaymentStatusResult {
  const { intervalMs = 3000, enabled = true } = options;

  const [payment, setPayment] = useState<PaymentView | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isPolling, setIsPolling] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const timeoutIdRef = useRef<NodeJS.Timeout | null>(null);
  const isMountedRef = useRef<boolean>(true);

  const fetchStatus = useCallback(async () => {
    if (!token || !token.trim()) return;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const data = await fetchCheckoutStatus(token, controller.signal);
      if (!isMountedRef.current) return;
      setPayment(data);
      setError(null);

      // Check if terminal
      if (TERMINAL_STATUSES.includes(data.status)) {
        setIsPolling(false);
      }
    } catch (err) {
      if (!isMountedRef.current) return;
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setError(formatCheckoutError(err).message);
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [token]);

  useEffect(() => {
    isMountedRef.current = true;

    if (!enabled || !token) {
      setIsLoading(false);
      setIsPolling(false);
      return;
    }

    // Initial load
    setIsLoading(true);
    void fetchStatus();

    // Start polling loop
    let isTerminated = false;
    setIsPolling(true);

    const poll = async () => {
      if (!isMountedRef.current || isTerminated) return;
      // Skip polling if tab is hidden
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        timeoutIdRef.current = setTimeout(poll, intervalMs);
        return;
      }

      await fetchStatus();

      // Check current payment status from state ref if needed
      timeoutIdRef.current = setTimeout(poll, intervalMs);
    };

    timeoutIdRef.current = setTimeout(poll, intervalMs);

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void fetchStatus();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isMountedRef.current = false;
      isTerminated = true;
      if (timeoutIdRef.current) {
        clearTimeout(timeoutIdRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [token, intervalMs, enabled, fetchStatus]);

  return {
    payment,
    status: payment?.status || null,
    isLoading,
    isPolling: isPolling && !TERMINAL_STATUSES.includes(payment?.status as PaymentStatus),
    error,
    refetch: fetchStatus,
    refresh: fetchStatus,
  };
}
