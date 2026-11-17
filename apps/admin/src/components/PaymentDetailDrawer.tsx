'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  X,
  Clock,
  CreditCard,
  AlertTriangle,
  Copy,
  ExternalLink,
  ShieldAlert,
  ShieldCheck,
  Info,
  Lock,
  FileCheck2,
  Database,
  Truck,
  ShoppingCart,
} from 'lucide-react';
import { AdminPayment } from '@/types/dashboard-view';
import {
  formatCurrencyVnd,
  formatDateTimeVi,
  getPaymentReconciliationMeta,
} from '@/lib/formatters';
import { PaymentStatusBadge } from './StatusBadge';
import { DrawerDetailLoadingSkeleton } from './LoadingSkeleton';
import { ModalDialog } from './ModalDialog';
import { OperationalTimeline } from './OperationalTimeline';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';

interface PaymentDetailDrawerProps {
  payment: AdminPayment | null;
  isOpen: boolean;
  onClose: () => void;
}

export function PaymentDetailDrawer({ payment, isOpen, onClose }: PaymentDetailDrawerProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const copy = useAdminClipboard();

  if (!isOpen || !payment) return null;

  const handleCopyCode = async () => {
    if (!payment.orderCode) return;
    if (await copy(payment.orderCode)) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleCopyRef = async () => {
    if (!payment.safeTransactionRef) return;
    if (await copy(payment.safeTransactionRef)) {
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2000);
    }
  };

  const isReconciling = payment.status === 'PAYMENT_REVIEW';
  const isFailed = payment.status === 'FAILED';
  const isPending = ['PENDING', 'CREATE_PENDING', 'CREATE_UNKNOWN'].includes(payment.status);
  const isPaid = payment.status === 'PAID';
  const showReviewAlert = Boolean(payment.needsReview || isReconciling || isFailed);
  const reconMeta = showReviewAlert
    ? getPaymentReconciliationMeta(payment.reconciliationReason, payment.status)
    : null;

  const channelLabel =
    payment.salesChannel === 'TELEGRAM_QR'
      ? 'payOS VietQR (Bot Telegram)'
      : payment.salesChannel === 'TELEGRAM_STARS'
        ? 'Telegram Stars'
      : payment.salesChannel === 'WEBSITE'
        ? 'payOS VietQR (Website)'
        : '—';

  return (
    <ModalDialog label="Chi tiết thanh toán" onClose={onClose}>
      <div
        role="presentation"
        className="absolute inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs dark:backdrop-blur-sm animate-dialog-backdrop cursor-pointer"
        onClick={onClose}
      />

      <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
        <div className="w-full sm:w-screen sm:max-w-xl max-h-[90vh] sm:max-h-full sm:h-full bg-white dark:bg-slate-900 shadow-2xl dark:shadow-[-20px_0_50px_rgba(0,0,0,0.85)] flex flex-col border-t border-slate-200 dark:border-slate-700/80 sm:border-t-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-700/80 dark:ring-1 dark:ring-white/10 rounded-t-2xl sm:rounded-none relative overflow-hidden">
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
            <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
            <div className="flex items-center justify-between w-full">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Chi tiết thanh toán payOS</h3>
                  <PaymentStatusBadge status={payment.status} />
                </div>
                <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                    {payment.orderCode || '—'}
                  </span>
                  {payment.orderCode && (
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      title="Sao chép mã đơn"
                      aria-label="Sao chép mã đơn"
                      className="p-0.5 rounded text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {copiedCode && (
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium animate-fade-in">
                      Đã sao chép!
                    </span>
                  )}

                  <span>•</span>
                  <span className="flex items-center gap-1 text-slate-400 dark:text-slate-500">
                    <Clock className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                    {formatDateTimeVi(payment.createdAt)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng chi tiết thanh toán"
                data-dialog-initial-focus
                className="p-1.5 rounded-xl text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all hover:scale-105 active:scale-95"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {payment.detailLoading ? (
              <DrawerDetailLoadingSkeleton type="payment" />
            ) : (
              <>
                {payment.detailError && (
                  <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-300 space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-rose-900 dark:text-rose-200">
                      <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                      <span>Lỗi tải chi tiết thanh toán</span>
                    </div>
                    <p role="alert">{payment.detailError}</p>
                  </div>
                )}

                {/* Reconciliation / Failure Alert Banner */}
                {showReviewAlert && reconMeta && (
                  <div className="rounded-2xl p-4 bg-rose-50/80 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 ring-1 ring-rose-200 dark:ring-rose-900/40 space-y-3">
                    <div className="flex items-center gap-2 text-rose-950 dark:text-rose-200 font-bold text-sm">
                      <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                      <span>
                        {isFailed
                          ? `Giao dịch thanh toán lỗi (${reconMeta.label})`
                          : `Cần đối soát thanh toán (${reconMeta.label})`}
                      </span>
                    </div>
                    <p className="text-xs text-rose-900 dark:text-rose-300 leading-relaxed">{reconMeta.description}</p>

                    <div className="p-3 rounded-xl bg-white/90 dark:bg-slate-800/90 border border-rose-200 dark:border-rose-800/60 text-xs text-slate-800 dark:text-slate-200 space-y-2">
                      <div className="flex items-center gap-1.5 font-semibold text-rose-900 dark:text-rose-300">
                        <Info className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                        Lưu ý khi xử lý thanh toán
                      </div>

                      <p className="text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
                        Chỉ xác nhận thanh toán và xử lý đơn hàng khi giao dịch đã được xác minh
                        thành công.
                      </p>

                      {reconMeta.actionGuidance && (
                        <div className="border-t border-rose-100 dark:border-rose-800/60 pt-1 text-[11px] text-slate-600 dark:text-slate-400">
                          <strong>Hướng dẫn xử lý:</strong> {reconMeta.actionGuidance}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {isPending && (
                  <div className="rounded-2xl p-3.5 bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                    <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">
                        {payment.status === 'CREATE_UNKNOWN'
                          ? 'Khởi tạo link payOS chưa rõ kết quả'
                          : payment.status === 'CREATE_PENDING'
                            ? 'Đang tạo liên kết thanh toán trên payOS'
                            : 'Đang chờ khách hàng hoàn tất chuyển khoản'}
                      </p>
                      {payment.expiresAt && (
                        <p className="text-[11px] text-amber-800/90 dark:text-amber-300 mt-0.5">
                          Hạn thanh toán: {formatDateTimeVi(payment.expiresAt)}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Transaction Overview Card */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 space-y-3.5 bg-white dark:bg-slate-800/50 shadow-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                      Chi tiết Giao dịch payOS
                    </span>
                    <span className="text-xs font-mono font-bold text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/40 px-2.5 py-1 rounded-lg border border-brand-200 dark:border-brand-800">
                      {formatCurrencyVnd(payment.amountVnd)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">Sản phẩm:</span>
                      <p className="font-semibold text-slate-800 dark:text-slate-200 line-clamp-2 mt-0.5">
                        {payment.productTitle || '—'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">Khách hàng:</span>
                      <p className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                        {payment.customerTg || '—'}
                      </p>
                      {payment.customerIdMasked && (
                        <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          ID: {payment.customerIdMasked}
                        </p>
                      )}
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">Kênh thanh toán:</span>
                      <p className="font-medium text-slate-700 dark:text-slate-300 mt-0.5">{channelLabel}</p>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">Mã tham chiếu rút gọn:</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <code className="font-mono text-xs text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                          {payment.safeTransactionRef || '—'}
                        </code>
                        {payment.safeTransactionRef && (
                          <button
                            type="button"
                            onClick={handleCopyRef}
                            title="Sao chép mã tham chiếu"
                            aria-label="Sao chép mã tham chiếu"
                            className="text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        )}
                        {copiedRef && <span className="text-[10px] text-emerald-600 dark:text-emerald-400">Đã chép</span>}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">payOS Order Code:</span>
                      <p className="font-mono text-slate-700 dark:text-slate-300 mt-0.5">
                        {payment.payosOrderCode ?? '—'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">payOS Payment Link ID:</span>
                      <p
                        className="font-mono text-slate-700 dark:text-slate-300 mt-0.5 truncate"
                        title={payment.payosPaymentLinkId ?? undefined}
                      >
                        {payment.payosPaymentLinkId ?? '—'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">Hạn thanh toán:</span>
                      <p className="text-slate-700 dark:text-slate-300 mt-0.5 tabular-nums">
                        {payment.expiresAt ? formatDateTimeVi(payment.expiresAt) : '—'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 text-[11px]">Thời điểm nhận tiền:</span>
                      <p className="text-slate-700 dark:text-slate-300 mt-0.5 tabular-nums">
                        {payment.paidAt ? formatDateTimeVi(payment.paidAt) : '—'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Cross-page links: Orders & Fulfillment */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 bg-slate-50/80 dark:bg-slate-800/60">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                      Liên kết đơn hàng
                    </span>
                    <div className="flex flex-wrap items-center gap-3">
                      {payment.orderCode && (
                        <Link
                          href={`/admin/orders?order=${encodeURIComponent(payment.orderCode)}`}
                          onClick={onClose}
                          className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 inline-flex items-center gap-1 hover:underline"
                        >
                          <ShoppingCart className="w-3.5 h-3.5" />
                          <span>Mở Đơn hàng</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      )}
                      {payment.orderCode && (isPaid || showReviewAlert) && (
                        <Link
                          href={`/admin/fulfillment?order=${encodeURIComponent(payment.orderCode)}`}
                          onClick={onClose}
                          className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 inline-flex items-center gap-1 hover:underline"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          <span>Mở Vận hành đơn</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    {isPaid
                      ? 'Giao dịch đã được thanh toán. Theo dõi tiến trình xử lý và giao sản phẩm tại mục Vận hành đơn.'
                      : 'Theo dõi và đối soát giao dịch tại đây. Để xử lý hoàn tiền hoặc quản lý đơn hàng, vui lòng truy cập mục tương ứng.'}
                  </p>
                </div>

                {/* Security Verification & Integrity Indicators */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 space-y-3 bg-white dark:bg-slate-800/50 shadow-xs">
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    Xác minh webhook & ghi nhận giao dịch
                  </h4>

                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
                      <div className="flex items-center gap-2">
                        <FileCheck2
                          className={`w-4 h-4 ${
                            payment.signatureVerified === true
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : payment.signatureVerified === false
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-400 dark:text-slate-500'
                          }`}
                        />
                        <div>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">Chữ ký webhook payOS</span>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {payment.signatureVerified === true
                              ? 'Đã xác thực chữ ký webhook hợp lệ'
                              : payment.signatureVerified === false
                                ? 'Sự kiện đối soát không có chữ ký webhook xác thực'
                                : 'Chưa nhận được webhook thanh toán từ payOS'}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                          payment.signatureVerified === true
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : payment.signatureVerified === false
                              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {payment.signatureVerified === true
                          ? 'Hợp lệ'
                          : payment.signatureVerified === false
                            ? 'Chưa xác thực'
                            : 'Chưa phát sinh'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
                      <div className="flex items-center gap-2">
                        <Database className="w-4 h-4 text-brand-600 dark:text-brand-400" />
                        <div>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">Xử lý idempotent</span>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {payment.idempotentProcessed === true
                              ? 'Sự kiện giao dịch đã được xử lý duy nhất'
                              : payment.idempotentProcessed === false
                                ? 'Sự kiện đang chờ xử lý trong hộp thư'
                                : 'Chưa phát sinh sự kiện từ cổng thanh toán'}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                          payment.idempotentProcessed === true
                            ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                            : payment.idempotentProcessed === false
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {payment.idempotentProcessed === true
                          ? 'Đã ghi nhận'
                          : payment.idempotentProcessed === false
                            ? 'Đang chờ'
                            : 'Chưa phát sinh'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Persisted Payment Events Timeline */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                      Lịch sử sự kiện thanh toán
                    </h4>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">Giờ ICT (UTC+7)</span>
                  </div>

                  <OperationalTimeline
                    items={payment.timeline.map((step) => ({
                      id: step.id,
                      label: step.step,
                      time: step.time,
                      status: step.status,
                      note: step.note,
                      referenceHash: step.referenceHash,
                    }))}
                    emptyMessage="Chưa có sự kiện thanh toán nào được ghi nhận."
                  />
                </div>
              </>
            )}
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 flex items-center justify-between text-xs shrink-0">
            <span className="text-slate-400 dark:text-slate-500 text-[11px]">
              {payment.isTestMode ? 'Chế độ thử nghiệm' : 'Thanh toán trực tuyến'}
            </span>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
