'use client';

import { CheckoutFormSkeleton } from './checkout-skeletons';

import React, { useEffect, useId } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ShieldCheck, AlertCircle, Package, User, Clock } from 'lucide-react';
import { useCart } from '@/lib/cart-context';
import { formatVnd } from '@/lib/checkout-client';
import { useCustomerAuth } from '@/lib/customer-auth-context';
import { useNotifications } from '@/lib/notifications';
import { useCheckoutSubmit } from '@/lib/use-checkout-submit';
import { CategoryBadge, StatusBadge } from '@/components/Badge';
import { isSupplierBalanceCode } from './supplier-balance-notice';
import {
  CheckoutAuthGuard,
  CheckoutEmptyCartGuard,
  CheckoutMultiItemPicker,
} from './checkout-guards';
import { CheckoutPaymentMethodSection } from './checkout-payment-method-section';
import { CheckoutSummarySidebar } from './checkout-summary-sidebar';

const WalletTopupModal = dynamic(
  () => import('@/components/customer-wallet/wallet-topup-modal').then((m) => m.WalletTopupModal),
  { ssr: false },
);

export function CheckoutView() {
  const formId = useId();
  const notifications = useNotifications();
  const {
    items,
    checkoutDraft,
    selectItemForCheckout,
    setCheckoutQuoteSnapshot,
    setCheckoutPaymentToken,
    setCheckoutIdempotencyKey,
    isLoaded,
  } = useCart();

  const { session, isLoading: isSessionLoading } = useCustomerAuth();
  const checkoutItem = checkoutDraft || (items.length === 1 ? items[0] : null);

  useEffect(() => {
    if (isLoaded && items.length === 1 && !checkoutDraft) {
      selectItemForCheckout(items[0]!.productId);
    }
  }, [isLoaded, items, checkoutDraft, selectItemForCheckout]);

  const {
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
  } = useCheckoutSubmit({
    checkoutItem,
    checkoutDraft,
    isLoaded,
    isSessionLoading,
    session,
    notifications,
    setCheckoutQuoteSnapshot,
    setCheckoutPaymentToken,
    setCheckoutIdempotencyKey,
  });

  if (!isLoaded || isSessionLoading) {
    return <CheckoutFormSkeleton />;
  }
  if (!session?.authenticated) {
    return <CheckoutAuthGuard />;
  }
  if (items.length === 0 && !checkoutItem) {
    return <CheckoutEmptyCartGuard />;
  }
  if (items.length > 1 && !checkoutDraft) {
    return <CheckoutMultiItemPicker items={items} onSelectItem={selectItemForCheckout} />;
  }

  const singleItem = checkoutItem!;
  const serverLine = quote?.lines[0];
  const finalUnitPrice = serverLine ? serverLine.unitPriceVnd : singleItem.priceVnd;
  const finalTotalVnd = serverLine
    ? serverLine.lineTotalVnd
    : singleItem.priceVnd * singleItem.quantity;
  const payableAmount = quote ? quote.totalVnd : finalTotalVnd;
  const isOutOfStock =
    typeof serverLine?.availableStock === 'number' &&
    serverLine.availableStock < singleItem.quantity;
  const isPriceChanged = Boolean(serverLine && serverLine.unitPriceVnd !== singleItem.priceVnd);
  const isWalletInsufficient = Boolean(
    paymentMethod === 'WALLET' &&
      session?.authenticated &&
      walletBalance !== null &&
      walletBalance < payableAmount,
  );
  const isWalletUnauthenticated = Boolean(paymentMethod === 'WALLET' && !session?.authenticated);
  const isCheckoutBlocked = Boolean(
    !quote ||
      !quote.quoteToken ||
      quote.lines[0]?.productId !== singleItem.productId ||
      quote.lines[0]?.quantity !== singleItem.quantity ||
      isOutOfStock ||
      quote.checkoutAllowed === false ||
      isSupplierBalanceCode(quoteErrorCode) ||
      isSupplierBalanceCode(submitErrorCode) ||
      isWalletInsufficient ||
      isWalletUnauthenticated,
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:py-12 sm:px-6 space-y-6 font-sans">
      <div className="border-b border-slate-200/80 pb-5 space-y-3">
        <div className="flex items-center justify-between">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500">
            <Link href="/" className="hover:text-slate-800 transition">
              Trang chủ
            </Link>
            <span className="text-slate-300">/</span>
            <Link href="/cart" className="hover:text-slate-800 transition">
              Giỏ hàng
            </Link>
            <span className="text-slate-300">/</span>
            <span className="text-brand-600 font-semibold">Xác nhận đơn hàng</span>
          </nav>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Xác nhận đơn hàng & Thanh toán
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              Kiểm tra thông tin chi tiết và tạo mã thanh toán VietQR.
            </p>
          </div>
          <StatusBadge
            tone="neutral"
            icon={<Clock className="h-3.5 w-3.5 text-slate-400" />}
            className="self-start sm:self-auto"
          >
            Chờ xác nhận đơn hàng
          </StatusBadge>
        </div>
      </div>

      <form
        id={formId}
        onSubmit={handleCreateCheckout}
        className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start"
      >
        <div className="lg:col-span-7 divide-y divide-slate-200/80">
          {/* Flat Section 1: Sản phẩm đăng ký mua */}
          <div className="pb-6 space-y-4">
            <div className="flex items-center justify-between pb-1">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Sản phẩm đăng ký mua
              </span>
              <Link href="/cart" className="text-xs font-semibold text-brand-600 hover:underline">
                Đổi sản phẩm
              </Link>
            </div>

            <div className="flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-none bg-brand-50 text-brand-600 border border-brand-200 font-bold">
                <Package className="h-7 w-7" />
              </div>
              <div className="min-w-0 flex-1">
                <CategoryBadge
                  label={singleItem.categoryName || 'Sản phẩm số'}
                  maxWidthClass="max-w-full"
                  className="uppercase tracking-wider text-[10px]"
                />
                <h2 className="mt-1 text-base sm:text-lg font-bold text-slate-900">
                  {singleItem.title}
                </h2>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span>
                    Số lượng: <strong className="text-slate-800">{singleItem.quantity}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Đơn giá:{' '}
                    <strong className="text-slate-800 tabular-nums">
                      {formatVnd(finalUnitPrice)}
                    </strong>
                  </span>
                  {typeof serverLine?.availableStock === 'number' && (
                    <>
                      <span>•</span>
                      <span
                        className={
                          isOutOfStock
                            ? 'text-rose-600 font-semibold'
                            : 'text-emerald-600 font-medium'
                        }
                      >
                        {isOutOfStock ? 'Tạm hết hàng' : `Còn lại: ${serverLine.availableStock}`}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {singleItem.purchaseInputs && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                  Thông tin kích hoạt đã cung cấp
                </span>
                <div className="space-y-1.5 text-xs">
                  {singleItem.purchaseInputs.customerEmail && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-slate-700 bg-slate-50 px-3 py-2 rounded-none">
                      <span className="text-slate-500 shrink-0">Email kích hoạt:</span>
                      <span className="font-mono font-medium break-all">
                        {singleItem.purchaseInputs.customerEmail}
                      </span>
                    </div>
                  )}
                  {singleItem.purchaseInputs.slotMonths && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-slate-700 bg-slate-50 px-3 py-2 rounded-none">
                      <span className="text-slate-500">Thời hạn gói:</span>
                      <span className="font-medium">
                        {singleItem.purchaseInputs.slotMonths} tháng
                      </span>
                    </div>
                  )}
                  {singleItem.purchaseInputs.customerAccounts &&
                    singleItem.purchaseInputs.customerAccounts.length > 0 && (
                      <div className="space-y-1 bg-slate-50 p-3 rounded-none">
                        <span className="text-slate-500 block mb-1">
                          Tài khoản nâng cấp ({singleItem.purchaseInputs.customerAccounts.length}):
                        </span>
                        {singleItem.purchaseInputs.customerAccounts.map((acc, i) => (
                          <div
                            key={i}
                            className="font-mono text-[11px] text-slate-800 pl-2 border-l border-brand-300 break-all"
                          >
                            #{i + 1}: {acc}
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              </div>
            )}

            {isPriceChanged && serverLine && (
              <div className="rounded-none border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 space-y-1">
                <p className="font-semibold">Giá sản phẩm vừa được cập nhật</p>
                <p className="text-[11px] leading-relaxed text-amber-800">
                  Đơn giá thực tế hiện tại là{' '}
                  <strong className="tabular-nums">{formatVnd(serverLine.unitPriceVnd)}</strong>{' '}
                  (trước đó: {formatVnd(singleItem.priceVnd)}).
                </p>
              </div>
            )}

            {isOutOfStock && serverLine && (
              <div className="rounded-none border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-800 space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                  <span>Tồn kho không đủ</span>
                </div>
                <p className="text-[11px] leading-relaxed text-rose-700">
                  Kho hàng hiện chỉ còn <strong>{serverLine.availableStock}</strong> sản phẩm, không
                  đủ số lượng <strong>{singleItem.quantity}</strong> bạn đặt mua. Vui lòng quay lại
                  giỏ hàng để điều chỉnh số lượng.
                </p>
              </div>
            )}

            <div className="pt-2 flex items-center justify-between text-xs text-slate-500">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>
                  {isQuoting
                    ? 'Đang kiểm tra giá và tồn kho...'
                    : quote
                      ? 'Giá và tồn kho đã được xác nhận'
                      : 'Đang kiểm tra tồn kho...'}
                </span>
              </span>
            </div>
          </div>

          {/* Flat Section 2: Thông tin nhận bản quyền */}
          <div className="py-6 space-y-3">
            <div className="flex items-center gap-2 text-slate-900">
              <User className="h-4 w-4 text-brand-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                Thông tin nhận sản phẩm
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-1">
              <div>
                <span className="text-[10px] text-slate-400 block uppercase font-medium">
                  Email tài khoản
                </span>
                <strong className="text-slate-900 font-semibold text-sm truncate block mt-0.5">
                  {session.email || 'Tài khoản Telegram / Khách'}
                </strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block uppercase font-medium">
                  Kênh giao dịch
                </span>
                <strong className="text-slate-900 font-semibold text-sm block mt-0.5">
                  Website PhoStore
                </strong>
              </div>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
              Thông tin đơn hàng và sản phẩm số sẽ được lưu trữ an toàn trong mục{' '}
              <strong className="text-slate-600">Lịch sử đơn hàng</strong> tại tài khoản này sau khi
              thanh toán thành công.
            </p>
          </div>

          {/* Flat Section 3: Phương thức thanh toán */}
          <CheckoutPaymentMethodSection
            paymentMethod={paymentMethod}
            onSelectPaymentMethod={setPaymentMethod}
            authenticated={Boolean(session?.authenticated)}
            walletBalance={walletBalance}
            isWalletLoading={isWalletLoading}
            isWalletInsufficient={isWalletInsufficient}
            payableAmount={payableAmount}
            onOpenTopup={() => setIsTopupModalOpen(true)}
          />
        </div>

        <CheckoutSummarySidebar
          singleItem={singleItem}
          quote={quote}
          isQuoting={isQuoting}
          couponError={couponError}
          submitState={submitState}
          submitError={submitError}
          submitErrorCode={submitErrorCode}
          submitErrorSupportUrl={submitErrorSupportUrl}
          quoteError={quoteError}
          quoteErrorCode={quoteErrorCode}
          quoteErrorSupportUrl={quoteErrorSupportUrl}
          finalUnitPrice={finalUnitPrice}
          finalTotalVnd={finalTotalVnd}
          isOutOfStock={isOutOfStock}
          isCheckoutBlocked={isCheckoutBlocked}
          isWalletInsufficient={isWalletInsufficient}
          isWalletUnauthenticated={isWalletUnauthenticated}
          paymentMethod={paymentMethod}
          onApplyCoupon={handleApplyCoupon}
          onRemoveCoupon={handleRemoveCoupon}
          onRetryQuote={retryQuote}
        />
      </form>

      {isTopupModalOpen && (
        <WalletTopupModal
          isOpen={isTopupModalOpen}
          onClose={() => setIsTopupModalOpen(false)}
          onSuccess={() => {
            setIsTopupModalOpen(false);
            void loadWalletBalance();
          }}
          csrfToken={session?.csrfToken}
          initialAmount={Math.max(10_000, payableAmount - (walletBalance ?? 0))}
        />
      )}
    </div>
  );
}
