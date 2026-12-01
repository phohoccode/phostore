'use client';

import { useState, useEffect, useRef, useCallback, type ChangeEvent, type FormEvent } from 'react';
import {
  formatVnd,
  generateTopupIdempotencyKey,
  createCustomerWalletTopup,
  fetchCustomerWalletTopupStatus,
  type CustomerWalletTopup,
} from './customer-wallet-client';

export const WALLET_TOPUP_PRESET_AMOUNTS = [
  50_000, 100_000, 200_000, 500_000, 1_000_000, 2_000_000,
] as const;
export const WALLET_TOPUP_MIN_AMOUNT = 10_000;
export const WALLET_TOPUP_MAX_AMOUNT = 10_000_000;
const POLLING_INTERVAL_MS = 3000;

const TERMINAL_TOPUP_STATUSES = new Set([
  'PAID_CREDITED',
  'EXPIRED',
  'FAILED',
  'RECONCILIATION_REQUIRED',
]);

interface UseWalletTopupOptions {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  csrfToken?: string;
  initialAmount?: number;
}

/**
 * Manages top-up amount selection, intent creation, Escape dismissal, and status polling.
 */
export function useWalletTopup({
  isOpen,
  onClose,
  onSuccess,
  csrfToken,
  initialAmount,
}: UseWalletTopupOptions) {
  const [step, setStep] = useState<'input' | 'qr'>('input');
  const [amountVnd, setAmountVnd] = useState<number>(initialAmount || 100_000);
  const [customInput, setCustomInput] = useState<string>(
    initialAmount ? String(initialAmount) : '100000',
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [topupData, setTopupData] = useState<CustomerWalletTopup | null>(null);

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (
      initialAmount &&
      initialAmount >= WALLET_TOPUP_MIN_AMOUNT &&
      initialAmount <= WALLET_TOPUP_MAX_AMOUNT
    ) {
      setAmountVnd(initialAmount);
      setCustomInput(String(initialAmount));
    }
  }, [initialAmount]);

  useEffect(() => {
    if (!isOpen) {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      setStep('input');
      setSubmitError(null);
      setIsSubmitting(false);
      setTopupData(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleSelectPreset = useCallback((amount: number) => {
    setAmountVnd(amount);
    setCustomInput(String(amount));
    setSubmitError(null);
  }, []);

  const handleCustomInputChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value.replace(/[^0-9]/g, '');
    setCustomInput(rawValue);
    const parsed = parseInt(rawValue, 10);
    setAmountVnd(Number.isNaN(parsed) ? 0 : parsed);
    setSubmitError(null);
  }, []);

  const handleCreateTopup = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (amountVnd < WALLET_TOPUP_MIN_AMOUNT || amountVnd > WALLET_TOPUP_MAX_AMOUNT) {
        setSubmitError(
          `Số tiền nạp tối thiểu là ${formatVnd(WALLET_TOPUP_MIN_AMOUNT)} và tối đa là ${formatVnd(WALLET_TOPUP_MAX_AMOUNT)}.`,
        );
        return;
      }

      setIsSubmitting(true);
      setSubmitError(null);

      try {
        const idempotencyKey = generateTopupIdempotencyKey();
        const topup = await createCustomerWalletTopup({ amountVnd, idempotencyKey }, csrfToken);
        setTopupData(topup);
        setStep('qr');
      } catch (err: unknown) {
        setSubmitError(
          err instanceof Error ? err.message : 'Không thể tạo yêu cầu nạp tiền lúc này.',
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [amountVnd, csrfToken],
  );

  const pollStatus = useCallback(async () => {
    if (!topupData?.id) return;
    try {
      const statusRes = await fetchCustomerWalletTopupStatus(topupData.id);
      setTopupData(statusRes);

      if (statusRes.status === 'PAID_CREDITED') {
        if (pollTimerRef.current) clearInterval(pollTimerRef.current);
        onSuccess?.();
      } else if (TERMINAL_TOPUP_STATUSES.has(statusRes.status)) {
        if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      }
    } catch {
      // Ignore background transient network hiccups
    }
  }, [topupData?.id, onSuccess]);

  useEffect(() => {
    if (step !== 'qr' || !topupData?.id || TERMINAL_TOPUP_STATUSES.has(topupData.status)) {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      return;
    }

    pollTimerRef.current = setInterval(pollStatus, POLLING_INTERVAL_MS);
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [step, topupData?.id, topupData?.status, pollStatus]);

  return {
    step,
    setStep,
    amountVnd,
    customInput,
    isSubmitting,
    submitError,
    topupData,
    handleSelectPreset,
    handleCustomInputChange,
    handleCreateTopup,
  };
}
