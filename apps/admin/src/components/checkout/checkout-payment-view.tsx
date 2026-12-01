'use client';

import { CheckoutPaymentSkeleton } from './checkout-skeletons';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { usePaymentStatus } from '@/lib/use-payment-status';
import { useCart } from '@/lib/cart-context';
import { formatVnd, getPaymentStatusMeta } from '@/lib/checkout-client';
import { StatusBadge, inferBadgeToneFromClasses } from '@/components/Badge';
import { CheckoutPaymentLoadError } from './checkout-payment-load-error';
import {
  PaymentClosedState,
  PaymentPaidState,
  PaymentPendingQrState,
  PaymentReviewState,
} from './checkout-payment-states';

interface CheckoutPaymentViewProps {
  token: string;
}

export function CheckoutPaymentView({ token }: CheckoutPaymentViewProps) {
  const { payment, isLoading: _isLoading, error, errorCode, errorStatus, refresh } =
    usePaymentStatus(token);
  const { reconcilePaidCheckout } = useCart();

  const [reconciledToken, setReconciledToken] = useState<string | null>(null);
  const [reconcileRetry, setReconcileRetry] = useState(0);

  const statusMeta = useMemo(() => getPaymentStatusMeta(payment?.status), [payment?.status]);

  // Reconcile only after the server reports a verified PAID state. The payment
  // token makes this idempotent across polling, refreshes and duplicate tabs.
  useEffect(() => {
    if (
      payment?.status !== 'PAID' ||
      reconciledToken === payment.token ||
      !payment.token ||
      !payment.productId
    )
      return;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    void reconcilePaidCheckout(payment.token, payment.productId, payment.quantity)
      .then(() => {
        if (!cancelled) setReconciledToken(payment.token);
      })
      .catch(() => {
        if (!cancelled) retry = setTimeout(() => setReconcileRetry((n) => n + 1), 1000);
      });
    return () => {
      cancelled = true;
      if (retry) clearTimeout(retry);
    };
  }, [
    payment?.status,
    payment?.token,
    payment?.productId,
    payment?.quantity,
    reconciledToken,
    reconcileRetry,
    reconcilePaidCheckout,
  ]);

  if (!payment) {
    if (error) {
      return (
        <CheckoutPaymentLoadError
          token={token}
          error={error}
          errorCode={errorCode}
          errorStatus={errorStatus}
          onRefresh={refresh}
        />
      );
    }
    return <CheckoutPaymentSkeleton />;
  }

  const isTerminalSuccess = payment.status === 'PAID';
  const isPending = payment.status === 'PENDING' || payment.status === 'CREATE_PENDING';
  const isReview = payment.status === 'PAYMENT_REVIEW' || payment.status === 'CREATE_UNKNOWN';
  const isFailedOrExpired =
    payment.status === 'EXPIRED' || payment.status === 'CANCELED' || payment.status === 'FAILED';

  const telegramSupportUrl = `https://t.me/phohoccode?text=${encodeURIComponent(
    `Chào PhoStore, tôi cần hỗ trợ kiểm tra đơn hàng: ${payment.publicCode} (${formatVnd(payment.amountVnd)})`,
  )}`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12 sm:px-6 space-y-6 font-sans">
      <div className="border-b border-slate-200/80 pb-5 space-y-3">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500">
          <Link href="/" className="hover:text-slate-800 transition">
            Trang chủ
          </Link>
          <span className="text-slate-300">/</span>
          <Link href="/cart" className="hover:text-slate-800 transition">
            Giỏ hàng
          </Link>
          <span className="text-slate-300">/</span>
          <span className="text-brand-600 font-semibold">Cổng thanh toán VietQR</span>
        </nav>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Chi tiết thanh toán đơn hàng
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Mã đơn hàng:{' '}
              <strong className="font-mono text-slate-800">{payment.publicCode}</strong>
            </p>
          </div>

          <div className="self-start sm:self-auto">
            <StatusBadge
              tone={inferBadgeToneFromClasses(statusMeta.badgeClass)}
              className="font-semibold"
            >
              {statusMeta.label}
            </StatusBadge>
          </div>
        </div>
      </div>

      {isTerminalSuccess && <PaymentPaidState payment={payment} />}
      {isPending && <PaymentPendingQrState payment={payment} />}
      {isReview && <PaymentReviewState telegramSupportUrl={telegramSupportUrl} onRefresh={refresh} />}
      {isFailedOrExpired && (
        <PaymentClosedState status={payment.status} telegramSupportUrl={telegramSupportUrl} />
      )}

      <div className="border-t border-slate-200/80 pt-4 text-xs text-slate-500 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          <span>Hệ thống kiểm tra thanh toán tự động qua VietQR 24/7.</span>
        </div>
        <div className="flex items-center gap-2">
          <span>Hỗ trợ kỹ thuật:</span>
          <a
            href="https://t.me/phohoccode"
            target="_blank"
            rel="noreferrer"
            className="text-brand-600 font-semibold hover:underline"
          >
            Telegram @phohoccode
          </a>
        </div>
      </div>
    </div>
  );
}
