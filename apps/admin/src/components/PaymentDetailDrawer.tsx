'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  X,
  Clock,
  User,
  ShoppingBag,
  CreditCard,
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  ShieldAlert,
  ShieldCheck,
  Info,
  QrCode,
  Lock,
  RefreshCw,
  AlertOctagon,
  FileCheck2,
  Database,
  ArrowRight,
  Truck,
} from 'lucide-react';
import { AdminPayment } from '@/types/dashboard-view';
import {
  formatCurrencyVnd,
  formatDateTimeVi,
  RECONCILIATION_REASON_META,
  COMPLIANCE_STATUS_META,
} from '@/lib/formatters';
import { PaymentStatusBadge, ComplianceBadge } from './StatusBadge';
import { DrawerDetailLoadingSkeleton } from './LoadingSkeleton';
import { Portal } from './Portal';
import { timelineEventLabel, domainReasonLabel } from '@/lib/admin-display';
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

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  if (!isOpen || !payment) return null;

  const handleCopyCode = async () => {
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
  const isPending = payment.status === 'PENDING_PAYMENT';
  const isPaid = payment.status === 'PAID';

  const reconMeta = payment.reconciliationReason
    ? RECONCILIATION_REASON_META[payment.reconciliationReason]
    : null;

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Chi tiết thanh toán"
      >
        {/* Backdrop */}
        <div
          role="presentation"
          className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs animate-dialog-backdrop cursor-pointer"
          onClick={onClose}
        />

        <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
          <div className="w-full sm:w-screen sm:max-w-xl max-h-[90vh] sm:max-h-full sm:h-full bg-white shadow-2xl flex flex-col border-t border-slate-200 sm:border-t-0 sm:border-l sm:border-slate-200 rounded-t-2xl sm:rounded-none relative overflow-hidden">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col bg-slate-50/60 shrink-0">
              {/* Mobile Drag Handle Indicator */}
              <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
              <div className="flex items-center justify-between w-full">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-slate-900">
                      Chi tiết thanh toán payOS
                    </h3>
                    <PaymentStatusBadge status={payment.status} />
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-500">
                    <span className="font-mono font-medium text-slate-700">
                      {payment.orderCode}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      title="Sao chép mã đơn"
                      className="p-0.5 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {copiedCode && (
                      <span className="text-[10px] text-emerald-600 font-medium animate-fade-in">
                        Đã sao chép!
                      </span>
                    )}

                    <span>•</span>
                    <span className="flex items-center gap-1 text-slate-400">
                      <Clock className="w-3 h-3 text-slate-400" />
                      {formatDateTimeVi(payment.createdAt)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Đóng chi tiết thanh toán"
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-all hover:scale-105 active:scale-95"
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
                    <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1">
                      <div className="flex items-center gap-1.5 font-bold text-rose-900">
                        <AlertTriangle className="w-4 h-4 text-rose-600" />
                        <span>Lỗi tải chi tiết thanh toán</span>
                      </div>
                      <p role="alert">{payment.detailError}</p>
                    </div>
                  )}

                  {/* Reconciliation Urgent Alert Banner if PAYMENT_REVIEW */}
              {isReconciling && reconMeta && (
                <div className="rounded-2xl p-4 bg-rose-50/80 border border-rose-300 ring-1 ring-rose-200 space-y-3">
                  <div className="flex items-center gap-2 text-rose-950 font-bold text-sm">
                    <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
                    <span>Cảnh báo: Đơn thanh toán cần đối soát ({reconMeta.label})</span>
                  </div>
                  <p className="text-xs text-rose-900 leading-relaxed">{reconMeta.description}</p>

                  {/* Invariant Rule Quote */}
                  <div className="p-3 rounded-xl bg-white/90 border border-rose-200 text-xs text-slate-800 space-y-2">
                    <div className="font-semibold text-rose-900 flex items-center gap-1.5">
                      <Info className="w-4 h-4 text-rose-600" />
                      Tránh mua trùng
                    </div>
                    <p className="text-slate-700 leading-relaxed text-[11px]">
                      Không mua lại khi chưa xác định kết quả thanh toán để tránh trừ tiền hai lần.
                    </p>
                    <div className="pt-1 text-[11px] text-slate-600 border-t border-rose-100">
                      <strong>Hướng dẫn xử lý:</strong> {reconMeta.actionGuidance}
                    </div>
                  </div>
                </div>
              )}

              {/* Transaction Overview Card */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3.5 bg-white">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-brand-600" />
                    Chi tiết Giao dịch payOS VietQR
                  </span>
                  <span className="text-xs font-mono font-bold text-brand-700 bg-brand-50 px-2.5 py-1 rounded-lg border border-brand-200">
                    {formatCurrencyVnd(payment.amountVnd)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 text-[11px]">Sản phẩm:</span>
                    <p className="font-semibold text-slate-800 line-clamp-2 mt-0.5">
                      {payment.productTitle}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[11px]">Khách hàng Telegram:</span>
                    <p className="font-semibold text-slate-800 mt-0.5 font-mono">
                      {payment.customerTg}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[11px]">Kênh thanh toán:</span>
                    <p className="font-medium text-slate-700 mt-0.5">
                      VietQR Trong Chat Bot (payOS)
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[11px]">Mã tham chiếu rút gọn:</span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <code className="font-mono text-xs text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded">
                        {payment.safeTransactionRef || 'Chưa có mã tham chiếu'}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyRef}
                        title="Sao chép mã tham chiếu"
                        className="text-slate-400 hover:text-slate-600"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      {copiedRef && <span className="text-[10px] text-emerald-600">Đã chép</span>}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[11px]">payOS Order Code:</span>
                    <p className="font-mono text-slate-700 mt-0.5">
                      {payment.payosOrderCode ?? 'Chưa cung cấp'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[11px]">payOS Payment Link ID:</span>
                    <p className="font-mono text-slate-700 mt-0.5 truncate">
                      {payment.payosPaymentLinkId ?? 'Chưa cung cấp'}
                    </p>
                  </div>
                </div>
              </div>

              {/* P05 Onward Fulfillment Status Card for verified paid orders */}
              {payment.status === 'PAID' && (
                <div className="rounded-2xl border border-slate-200 p-4 space-y-2.5 bg-slate-50/80">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <Truck className="w-4 h-4 text-brand-600" />
                      Trạng thái vận hành đơn
                    </span>
                    <Link
                      href={`/fulfillment?order=${payment.orderCode}`}
                      onClick={onClose}
                      className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1 hover:underline"
                    >
                      Xem tiến trình vận hành <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Đã thanh toán chưa có nghĩa là đã giao hàng.
                  </p>
                </div>
              )}

              {/* Security Verification & Integrity Indicators */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Xác minh giao dịch
                </h4>

                <div className="space-y-2.5 text-xs">
                  {/* SHA-256 HMAC Checksum */}
                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                    <div className="flex items-center gap-2">
                      <FileCheck2
                        className={`w-4 h-4 ${payment.isChecksumVerified === true ? 'text-emerald-600' : 'text-slate-400'}`}
                      />
                      <div>
                        <span className="font-semibold text-slate-800">Chữ ký thanh toán</span>
                        <p className="text-[11px] text-slate-500">
                          {payment.isChecksumVerified === true
                            ? 'Đã xác thực thông báo thanh toán'
                            : 'Chưa xác thực thông báo thanh toán'}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        payment.isChecksumVerified === true
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-rose-100 text-rose-800 border-rose-200'
                      }`}
                    >
                      {payment.isChecksumVerified === true ? 'Hợp lệ' : 'Chưa xác minh'}
                    </span>
                  </div>

                  {/* Idempotency & Dedupe Indicator */}
                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                    <div className="flex items-center gap-2">
                      <Database className="w-4 h-4 text-brand-600" />
                      <div>
                        <span className="font-semibold text-slate-800">Ghi nhận giao dịch</span>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        payment.isIdempotentProcessed === true
                          ? 'bg-blue-100 text-blue-800 border-blue-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {payment.isIdempotentProcessed === true
                        ? 'Đã ghi nhận'
                        : payment.isIdempotentProcessed === false
                          ? 'Chưa ghi nhận'
                          : 'Chưa xác minh'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Standard 5-Step Order & Payment Timeline */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Quy trình thanh toán và chuyển giao
                  </h4>
                  <span className="text-[11px] text-slate-400 font-mono">Giờ ICT (UTC+7)</span>
                </div>

                <div className="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                  {payment.timeline.length === 0 && (
                    <p className="text-xs text-slate-500">Chưa có sự kiện xử lý.</p>
                  )}
                  {payment.timeline.map((step, idx) => {
                    const isDone = step.status === 'completed';
                    const isFail = step.status === 'failed';
                    const isCurr = step.status === 'current';

                    return (
                      <div key={idx} className="relative flex items-start gap-3">
                        <div
                          className={`absolute -left-5 mt-1 w-2.5 h-2.5 rounded-full ring-4 ring-white shrink-0 ${
                            isDone
                              ? 'bg-emerald-500'
                              : isFail
                                ? 'bg-rose-500'
                                : isCurr
                                  ? 'bg-amber-500 animate-pulse'
                                  : 'bg-slate-300'
                          }`}
                        />
                        <div className="flex-1 space-y-0.5">
                          <div className="flex items-center justify-between text-xs">
                            <span
                              className={`font-semibold ${
                                isDone
                                  ? 'text-slate-800'
                                  : isFail
                                    ? 'text-rose-700 font-bold'
                                    : isCurr
                                      ? 'text-amber-800 font-bold'
                                      : 'text-slate-400'
                              }`}
                            >
                              {timelineEventLabel(step.step)}
                            </span>
                            <span className="text-[11px] text-slate-400 font-mono">
                              {step.time}
                            </span>
                          </div>
                          {step.note && (
                            <p
                              className={`text-[11px] p-1.5 rounded-lg border ${
                                isFail
                                  ? 'bg-rose-50 text-rose-700 border-rose-200 font-medium'
                                  : isCurr
                                    ? 'bg-amber-50 text-amber-800 border-amber-200 font-medium'
                                    : 'bg-slate-50 text-slate-500 border-slate-100'
                              }`}
                            >
                              {domainReasonLabel(step.note)}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Read-Only Safety Disclaimer */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-500 space-y-1">
                <div className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-slate-400" />
                  Nguyên tắc Bảo mật Giao diện Admin:
                </div>
                <p>
                  Thông tin bí mật và raw webhook payload không hiển thị trong giao diện quản trị.
                </p>
              </div>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between text-xs">
              <span className="text-slate-400 text-[11px]">
                {payment.isTestMode ? 'Thanh toán kiểm thử nội bộ' : 'Thanh toán live'}
              </span>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 transition-colors shadow-xs"
              >
                Đóng chi tiết
              </button>
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}
