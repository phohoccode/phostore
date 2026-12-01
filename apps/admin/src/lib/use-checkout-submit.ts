'use client';

import { useState, useEffect, useCallback, useRef, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  buildCartQuoteItems,
  createCheckout,
  formatCheckoutError,
  formatVnd,
} from './checkout-client';
import { useCheckoutQuote } from './use-checkout-quote';
import { checkoutPaymentCache } from './query-cache';
import { fetchCustomerWallet } from './customer-wallet-client';
import { isSupplierBalanceCode } from '@/components/checkout/supplier-balance-notice';
import type { CheckoutDraft, CartItem } from './cart-context';
import type { CustomerSessionData } from './customer-auth-client';
import type { useNotifications } from './notifications';

export type CheckoutSubmitState = 'idle' | 'creating' | 'navigating';

export interface UseCheckoutSubmitOptions {
  checkoutItem: CartItem | null;
  checkoutDraft: CheckoutDraft | null;
  isLoaded: boolean;
  isSessionLoading: boolean;
  session: CustomerSessionData | null;
  notifications: ReturnType<typeof useNotifications>;
  setCheckoutQuoteSnapshot: (productId: string, unitPriceVnd: number, version: number) => void;
  setCheckoutPaymentToken: (token: string) => void;
  setCheckoutIdempotencyKey: (key: string) => void;
}

/**
 * Manages customer wallet balance loading, coupon/quote revalidation, and idempotent checkout submission.
 */
export function useCheckoutSubmit({
  checkoutItem,
  checkoutDraft,
  isLoaded,
  isSessionLoading,
  session,
  notifications,
  setCheckoutQuoteSnapshot,
  setCheckoutPaymentToken,
  setCheckoutIdempotencyKey,
}: UseCheckoutSubmitOptions) {
  const router = useRouter();
  // Keep latest coupon code without changing loadQuote's identity and retriggering the quote effect.
  const couponCode = useRef<string | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const couponToastId = useRef<string | null>(null);
  const submitToastId = useRef<string | null>(null);

  const [submitState, setSubmitState] = useState<CheckoutSubmitState>('idle');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitErrorCode, setSubmitErrorCode] = useState<string | null>(null);
  const [submitErrorSupportUrl, setSubmitErrorSupportUrl] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'PAYOS_QR' | 'WALLET'>('PAYOS_QR');
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [isWalletLoading, setIsWalletLoading] = useState(false);
  const [isTopupModalOpen, setIsTopupModalOpen] = useState(false);
  const submitLock = useRef(false);

  useEffect(
    () => () => {
      if (couponToastId.current) notifications.dismiss(couponToastId.current);
      if (submitToastId.current) notifications.dismiss(submitToastId.current);
    },
    [notifications],
  );

  const loadWalletBalance = useCallback(async () => {
    if (!session?.authenticated) return;
    setIsWalletLoading(true);
    try {
      const data = await fetchCustomerWallet();
      setWalletBalance(data.availableBalanceVnd);
    } catch {
      // Wallet might not be enabled or user not logged in
    } finally {
      setIsWalletLoading(false);
    }
  }, [session?.authenticated]);

  useEffect(() => {
    void loadWalletBalance();
  }, [loadWalletBalance]);

  const {
    quote,
    isQuoting,
    quoteError,
    quoteErrorCode,
    quoteErrorSupportUrl,
    loadQuote,
    cancel: cancelCheckoutQuote,
  } = useCheckoutQuote({
    onQuote: (nextQuote, discountCode) => {
      if (nextQuote.appliedCode) couponCode.current = nextQuote.appliedCode.code;
      else if (discountCode) couponCode.current = null;
      const line = nextQuote.lines[0];
      if (line) setCheckoutQuoteSnapshot(line.productId, line.unitPriceVnd, line.version);
    },
    onDiscountError: (formatted) => {
      if (
        formatted.code?.startsWith('DISCOUNT_') ||
        formatted.code === 'DISCOUNTS_UNAVAILABLE' ||
        formatted.code === 'MULTI_ITEM_DISCOUNT_UNSUPPORTED'
      ) {
        couponCode.current = null;
      }
      setCouponError(formatted.message);
      if (couponToastId.current) notifications.dismiss(couponToastId.current);
      couponToastId.current = notifications.notify({
        kind: 'error',
        title: 'Không thể áp dụng mã giảm giá',
        description: formatted.message,
      });
    },
  });

  const handleApplyCoupon = useCallback(
    (codeToApply: string) => {
      setCouponError(null);
      if (couponToastId.current) notifications.dismiss(couponToastId.current);
      if (checkoutItem) {
        void loadQuote([checkoutItem], {
          csrfToken: session?.csrfToken,
          discountCode: codeToApply,
        });
      }
    },
    [checkoutItem, loadQuote, notifications, session?.csrfToken],
  );

  const handleRemoveCoupon = useCallback(() => {
    couponCode.current = null;
    setCouponError(null);
    if (couponToastId.current) notifications.dismiss(couponToastId.current);
    if (checkoutItem) {
      void loadQuote([checkoutItem], { csrfToken: session?.csrfToken, discountCode: null });
    }
  }, [checkoutItem, loadQuote, notifications, session?.csrfToken]);

  useEffect(() => {
    if (!isLoaded || isSessionLoading) return;

    if (session?.authenticated && checkoutItem) {
      void loadQuote([checkoutItem], {
        csrfToken: session?.csrfToken,
        discountCode: couponCode.current,
      });
    }
    return cancelCheckoutQuote;
  }, [
    checkoutItem,
    isLoaded,
    session?.authenticated,
    session?.csrfToken,
    isSessionLoading,
    loadQuote,
    cancelCheckoutQuote,
  ]);

  useEffect(() => {
    if (!quote || !checkoutItem || submitState !== 'idle') return;
    const timer = setTimeout(
      () => {
        void loadQuote([checkoutItem], {
          csrfToken: session?.csrfToken,
          discountCode: couponCode.current,
        });
      },
      Math.max(1000, Date.parse(quote.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [quote, checkoutItem, submitState, session?.csrfToken, loadQuote]);

  const handleCreateCheckout = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (
        submitLock.current ||
        submitState !== 'idle' ||
        !checkoutItem ||
        !quote ||
        !quote.quoteToken ||
        quote.lines[0]?.productId !== checkoutItem.productId ||
        quote.lines[0]?.quantity !== checkoutItem.quantity ||
        Date.parse(quote.expiresAt) <= Date.now()
      )
        return;

      if (paymentMethod === 'WALLET') {
        if (!session?.authenticated) {
          setSubmitError('Vui lòng đăng nhập tài khoản để sử dụng số dư trong ví.');
          return;
        }
        if (walletBalance !== null && walletBalance < quote.totalVnd) {
          setSubmitError(
            `Số dư ví không đủ để thanh toán. Bạn còn thiếu ${formatVnd(quote.totalVnd - walletBalance)}.`,
          );
          return;
        }
      }

      submitLock.current = true;
      const targetItem = checkoutItem;
      setSubmitState('creating');
      if (submitToastId.current) notifications.dismiss(submitToastId.current);
      setSubmitError(null);
      setSubmitErrorCode(null);
      setSubmitErrorSupportUrl(null);

      try {
        const randomSuffix = Math.random().toString(36).substring(2, 10);
        const idempotencyKey =
          checkoutDraft?.idempotencyKey ??
          `ck_${Date.now()}_${targetItem.productId.substring(0, 8)}_${randomSuffix}`;
        setCheckoutIdempotencyKey(idempotencyKey);
        const purchaseInputs = buildCartQuoteItems([targetItem])[0]?.purchaseInputs;

        const paymentView = await createCheckout(
          {
            productId: targetItem.productId,
            quantity: targetItem.quantity,
            idempotencyKey,
            paymentMethod,
            ...(quote.appliedCode ? { discountCode: quote.appliedCode.code } : {}),
            ...(quote?.quoteToken ? { quoteToken: quote.quoteToken } : {}),
            ...(purchaseInputs ? { purchaseInputs } : {}),
          },
          undefined,
          session?.csrfToken,
        );

        checkoutPaymentCache.set(paymentView.token, paymentView);
        setCheckoutPaymentToken(paymentView.token);

        setSubmitState('navigating');
        router.push(`/checkout/${paymentView.token}`);
      } catch (err: unknown) {
        const formatted = formatCheckoutError(err);
        setSubmitError(formatted.message);
        setSubmitErrorCode(formatted.code || null);
        setSubmitErrorSupportUrl(formatted.supportUrl || null);
        if (!isSupplierBalanceCode(formatted.code)) {
          submitToastId.current = notifications.notify({
            kind: 'error',
            title:
              formatted.code === 'SALES_MAINTENANCE'
                ? 'Cửa hàng tạm dừng nhận đơn'
                : 'Không thể tạo thanh toán',
            description: formatted.message,
          });
        }
        setSubmitState('idle');
        submitLock.current = false;
        if (
          formatted.code === 'QUOTE_CHANGED' ||
          (formatted.code && formatted.code.startsWith('DISCOUNT_'))
        ) {
          void loadQuote([targetItem], {
            csrfToken: session?.csrfToken,
            discountCode: couponCode.current,
          });
        }
      }
    },
    [
      submitState,
      checkoutItem,
      quote,
      paymentMethod,
      session?.authenticated,
      session?.csrfToken,
      walletBalance,
      notifications,
      checkoutDraft?.idempotencyKey,
      setCheckoutIdempotencyKey,
      setCheckoutPaymentToken,
      router,
      loadQuote,
    ],
  );

  const retryQuote = useCallback(() => {
    if (!checkoutItem) return;
    void loadQuote([checkoutItem], {
      csrfToken: session?.csrfToken,
      discountCode: couponCode.current,
    });
  }, [checkoutItem, loadQuote, session?.csrfToken]);

  return {
    couponError,
    quote,
    isQuoting,
    quoteError,
    quoteErrorCode,
    quoteErrorSupportUrl,
    submitState,
    submitError,
    submitErrorCode,
    submitErrorSupportUrl,
    paymentMethod,
    setPaymentMethod,
    walletBalance,
    isWalletLoading,
    loadWalletBalance,
    isTopupModalOpen,
    setIsTopupModalOpen,
    handleApplyCoupon,
    handleRemoveCoupon,
    handleCreateCheckout,
    retryQuote,
  };
}
