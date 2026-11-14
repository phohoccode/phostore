'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import {
  fetchCheckoutStatus,
  type PaymentView,
  type PaymentStatus,
  formatCheckoutError,
} from './checkout-client';
import { checkoutPaymentCache } from './query-cache';

export interface UsePaymentStatusOptions {
  intervalMs?: number;
  enabled?: boolean;
}

export interface UsePaymentStatusResult {
  payment: PaymentView | null;
  status: PaymentStatus | null;
  isLoading: boolean;
  isPolling: boolean;
  error: string | null;
  errorCode: string | null;
  errorStatus: number | null;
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

  // Initial data check from memory cache to avoid flash during client route navigation
  const cached = token ? checkoutPaymentCache.get(token)?.data as PaymentView | undefined : undefined;

  const [payment, setPayment] = useState<PaymentView | null>(cached || null);
  const [isLoading, setIsLoading] = useState<boolean>(!cached);
  const [isPolling, setIsPolling] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const timeoutIdRef = useRef<NodeJS.Timeout | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const requestIdRef = useRef<number>(0);
  const paymentRef = useRef<PaymentView | null>(cached || null);

  // Keep paymentRef up to date
  useEffect(() => {
    paymentRef.current = payment;
  }, [payment]);

  const fetchStatus = useCallback(async () => {
    if (!token || !token.trim()) return;

    // Increment request ID to ignore stale responses
    const requestId = ++requestIdRef.current;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const data = await fetchCheckoutStatus(token, controller.signal);

      // Ignore if unmounted or if another newer request started
      if (!isMountedRef.current || requestId !== requestIdRef.current) return;

      checkoutPaymentCache.set(token, data);
      setPayment(data);
      setError(null);
      setErrorCode(null);
      setErrorStatus(null);
      setIsLoading(false);

      // Stop polling on terminal statuses
      if (TERMINAL_STATUSES.includes(data.status)) {
        setIsPolling(false);
        if (timeoutIdRef.current) {
          clearTimeout(timeoutIdRef.current);
          timeoutIdRef.current = null;
        }
      }
    } catch (err: unknown) {
      // If unmounted or stale request, ignore completely
      if (!isMountedRef.current || requestId !== requestIdRef.current) return;

      const isAborted =
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError') ||
        controller.signal.aborted;

      if (isAborted) {
        // Abort was intentional (cancelled for newer request or unmount)
        return;
      }

      const formatted = formatCheckoutError(err);
      setError(formatted.message);
      setErrorCode(formatted.code || null);
      setErrorStatus(formatted.status || null);
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    isMountedRef.current = true;

    // Reset state on token change if not matching current payment
    if (paymentRef.current && paymentRef.current.token !== token) {
      const freshCached = checkoutPaymentCache.get(token)?.data as PaymentView | undefined;
      setPayment(freshCached || null);
      setIsLoading(!freshCached);
      setError(null);
      setErrorCode(null);
      setErrorStatus(null);
    }

    if (!enabled || !token) {
      setIsLoading(false);
      setIsPolling(false);
      return;
    }

    // Trigger initial fetch
    void fetchStatus();

    // Start background polling loop
    let isTerminated = false;
    setIsPolling(true);

    const schedulePoll = () => {
      if (!isMountedRef.current || isTerminated) return;
      if (timeoutIdRef.current) {
        clearTimeout(timeoutIdRef.current);
      }
      timeoutIdRef.current = setTimeout(async () => {
        if (!isMountedRef.current || isTerminated) return;

        // Skip polling if tab is hidden
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          schedulePoll();
          return;
        }

        // Only poll if not already terminal
        if (paymentRef.current && TERMINAL_STATUSES.includes(paymentRef.current.status)) {
          setIsPolling(false);
          return;
        }

        await fetchStatus();
        schedulePoll();
      }, intervalMs);
    };

    schedulePoll();

    const handleVisibilityChange = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        isMountedRef.current
      ) {
        if (!paymentRef.current || !TERMINAL_STATUSES.includes(paymentRef.current.status)) {
          void fetchStatus();
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isMountedRef.current = false;
      isTerminated = true;
      if (timeoutIdRef.current) {
        clearTimeout(timeoutIdRef.current);
        timeoutIdRef.current = null;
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
    isLoading: isLoading && !payment,
    isPolling: isPolling && !TERMINAL_STATUSES.includes(payment?.status as PaymentStatus),
    error,
    errorCode,
    errorStatus,
    refetch: fetchStatus,
    refresh: fetchStatus,
  };
}
