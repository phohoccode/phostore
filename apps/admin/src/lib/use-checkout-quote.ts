'use client';

import { useCallback, useRef, useState } from 'react';
import type { CartItem } from './cart-context';
import {
  buildCartQuoteItems,
  fetchCartQuote,
  formatCheckoutError,
  type CartQuoteData,
} from './checkout-client';

type FormattedQuoteError = ReturnType<typeof formatCheckoutError>;

type UseCheckoutQuoteOptions = {
  onQuote?: (quote: CartQuoteData, discountCode: string | null) => void;
  onDiscountError?: (error: FormattedQuoteError) => void;
};

type LoadQuoteOptions = {
  csrfToken?: string | null;
  discountCode?: string | null;
};

function isDiscountError(code: string | undefined): boolean {
  return Boolean(
    code?.startsWith('DISCOUNT_') ||
    code === 'DISCOUNTS_UNAVAILABLE' ||
    code === 'MULTI_ITEM_DISCOUNT_UNSUPPORTED',
  );
}

export function useCheckoutQuote(options: UseCheckoutQuoteOptions = {}) {
  const [quote, setQuote] = useState<CartQuoteData | null>(null);
  const [isQuoting, setIsQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteErrorCode, setQuoteErrorCode] = useState<string | null>(null);
  const [quoteErrorSupportUrl, setQuoteErrorSupportUrl] = useState<string | null>(null);
  const requestId = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const cancel = useCallback(() => {
    requestId.current += 1;
    abortRef.current?.abort();
  }, []);

  const loadQuote = useCallback(
    async (items: readonly CartItem[], request: LoadQuoteOptions = {}) => {
      if (items.length === 0) {
        requestId.current += 1;
        abortRef.current?.abort();
        setQuote(null);
        setQuoteError(null);
        setQuoteErrorCode(null);
        setQuoteErrorSupportUrl(null);
        return null;
      }

      const currentRequestId = ++requestId.current;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const payload = buildCartQuoteItems(items);
      const discountCode = request.discountCode ?? null;

      setIsQuoting(true);
      setQuoteError(null);
      setQuoteErrorCode(null);
      setQuoteErrorSupportUrl(null);

      const applyQuote = (nextQuote: CartQuoteData) => {
        if (currentRequestId !== requestId.current || controller.signal.aborted) return false;
        setQuote(nextQuote);
        optionsRef.current.onQuote?.(nextQuote, discountCode);
        return true;
      };

      try {
        const nextQuote = await fetchCartQuote(
          { items: payload, ...(discountCode ? { discountCode } : {}) },
          controller.signal,
          request.csrfToken,
        );
        applyQuote(nextQuote);
        return nextQuote;
      } catch (error: unknown) {
        const formatted = formatCheckoutError(error);
        if (currentRequestId !== requestId.current || controller.signal.aborted) return null;

        if (discountCode) optionsRef.current.onDiscountError?.(formatted);
        if (discountCode && isDiscountError(formatted.code)) {
          try {
            const baseQuote = await fetchCartQuote(
              { items: payload },
              controller.signal,
              request.csrfToken,
            );
            if (applyQuote(baseQuote)) return baseQuote;
            return null;
          } catch (baseError: unknown) {
            if (currentRequestId !== requestId.current || controller.signal.aborted) return null;
            const baseFormatted = formatCheckoutError(baseError);
            setQuoteError(baseFormatted.message);
            setQuoteErrorCode(baseFormatted.code || null);
            setQuoteErrorSupportUrl(baseFormatted.supportUrl || null);
            setQuote(null);
            return null;
          }
        }

        setQuoteError(formatted.message);
        setQuoteErrorCode(formatted.code || null);
        setQuoteErrorSupportUrl(formatted.supportUrl || null);
        setQuote(null);
        return null;
      } finally {
        if (currentRequestId === requestId.current) setIsQuoting(false);
      }
    },
    [],
  );

  return {
    quote,
    isQuoting,
    quoteError,
    quoteErrorCode,
    quoteErrorSupportUrl,
    loadQuote,
    cancel,
  };
}
