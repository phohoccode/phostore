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

interface PaymentDetailDrawerProps {
  payment: AdminPayment | null;
  isOpen: boolean;
  onClose: () => void;
  onSimulateReconcileDemo?: (paymentId: string) => void;
}

export function PaymentDetailDrawer({
  payment,
  isOpen,
  onClose,
  onSimulateReconcileDemo,
}: PaymentDetailDrawerProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !payment) return null;

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(payment.orderCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyRef = () => {
    navigator.clipboard?.writeText(payment.safeTransactionRef);
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 2000);
  };

  const isReconciling = payment.status === 'PAYMENT_REVIEW';
  const isFailed = payment.status === 'FAILED';
  const isPending = payment.status === 'PENDING_PAYMENT';
  const isPaid = payment.status === 'PAID';

  const reconMeta = payment.reconciliationReason
    ? RECONCILIATION_REASON_META[payment.reconciliationReason]
    : null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true">
      {/* Backdrop */}
      <div
        role="presentation"
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity duration-200"
        onClick={onClose}
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-6 sm:pl-10">
        <div className="w-screen max-w-xl bg-white shadow-2xl flex flex-col border-l border-slate-200">
          {/* Header */}
          <div className="p-5 border-b border-slate-100 flex items-start justify-between bg-slate-50/70">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="font-mono text-base font-bold text-slate-900">
                  {payment.orderCode}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  title="Sao chép mã đơn"
                  className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-200/60"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                {copiedCode && (
                  <span className="text-[10px] text-emerald-600 font-medium animate-fade-in">
                    Đã sao chép!
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 uppercase tracking-wider">
                  Test-Only
                </span>
              </div>
              <p className="text-xs text-slate-400 flex items-center gap-1">
                <Clock className="w-3 h-3 text-slate-400" />
                Khởi tạo (ICT): {formatDateTimeVi(payment.createdAt)}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <PaymentStatusBadge status={payment.status} />
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng chi tiết thanh toán"
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {/* Demo Notice Feedback Toast */}
            {demoNotice && (
              <div className="p-3.5 rounded-xl bg-brand-50 border border-brand-200 text-xs text-brand-900 flex items-start justify-between gap-2 shadow-xs">
                <span>{demoNotice}</span>
                <button
                  type="button"
                  onClick={() => setDemoNotice(null)}
                  className="text-brand-600 hover:text-brand-800 font-bold"
                >
                  Đóng
                </button>
              </div>
            )}

            {/* Platform Compliance Blocked Alert Banner */}
            <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-300 ring-1 ring-amber-200 space-y-2">
              <div className="flex items-center gap-2 text-amber-950 font-bold text-xs">
                <AlertOctagon className="w-4 h-4 text-amber-700 shrink-0" />
                <span>{COMPLIANCE_STATUS_META.PLATFORM_COMPLIANCE_BLOCKED.title}</span>
              </div>
              <p className="text-xs text-amber-900/90 leading-relaxed">
                {COMPLIANCE_STATUS_META.PLATFORM_COMPLIANCE_BLOCKED.description}
              </p>
              <div className="pt-1 flex items-center gap-2 text-[11px] font-medium text-amber-800">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                <span>Môi trường: payOS Test/Sandbox • Không có dòng tiền VND thật</span>
              </div>
            </div>

            {/* Reconciliation Urgent Alert Banner if PAYMENT_REVIEW */}
            {isReconciling && reconMeta && (
              <div className="rounded-2xl p-4 bg-rose-50/80 border border-rose-300 ring-1 ring-rose-200 space-y-3">
                <div className="flex items-center gap-2 text-rose-950 font-bold text-sm">
                  <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
                  <span>Cảnh báo: Đơn thanh toán cần đối soát ({reconMeta.label})</span>
                </div>
                <p className="text-xs text-rose-900 leading-relaxed">
                  {reconMeta.description}
                </p>

                {/* Invariant Rule Quote */}
                <div className="p-3 rounded-xl bg-white/90 border border-rose-200 text-xs text-slate-800 space-y-2">
                  <div className="font-semibold text-rose-900 flex items-center gap-1.5">
                    <Info className="w-4 h-4 text-rose-600" />
                    Nguyên tắc bất biến P00 ARCHITECTURE:
                  </div>
                  <p className="text-slate-700 leading-relaxed text-[11px]">
                    <strong>Không thử mua lại mù quáng:</strong> Khi giao dịch chưa xác định rõ ràng trạng thái thanh toán hoặc có sự sai lệch số tiền/chữ ký, hệ thống <em>tuyệt đối không gửi lại lệnh POST sang SumiStore</em> để ngăn ngừa rủi ro trừ tiền kép (double debit).
                  </p>
                  <div className="pt-1 text-[11px] text-slate-600 border-t border-rose-100">
                    <strong>Hướng dẫn xử lý:</strong> {reconMeta.actionGuidance}
                  </div>
                </div>

                {/* Simulated action buttons */}
                <div className="pt-1 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (onSimulateReconcileDemo) onSimulateReconcileDemo(payment.id);
                      setDemoNotice('Mô phỏng UI: Đã đánh dấu đối soát thành công. Hệ thống không thay đổi dữ liệu thật khi chưa có API.');
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-xs transition-colors"
                  >
                    Mô phỏng: Xác nhận đối soát hợp lệ
                  </button>
                  <button
                    type="button"
                    disabled
                    title="Nút bị khóa vì backend P04 chưa cung cấp endpoint hủy đơn có chữ ký"
                    className="px-3.5 py-1.5 rounded-xl bg-slate-100 border border-slate-300 text-slate-400 text-xs font-semibold cursor-not-allowed"
                  >
                    Hủy & hoàn tiền (Chờ API)
                  </button>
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
                      {payment.safeTransactionRef}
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
                    {payment.payosOrderCode}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px]">payOS Payment Link ID:</span>
                  <p className="font-mono text-slate-700 mt-0.5 truncate">
                    {payment.payosPaymentLinkId}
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
                    Trạng thái Vận hành P05 (Onward Fulfillment)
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
                  Đơn hàng đã được xác minh thanh toán thành công (TEST mode). Tác vụ mua hàng và gửi key đang được quản lý tại trang Vận hành đơn.
                </p>
              </div>
            )}

            {/* Security Verification & Integrity Indicators */}
            <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Kiểm tra Chữ ký số & An toàn Dữ liệu
              </h4>

              <div className="space-y-2.5 text-xs">
                {/* SHA-256 HMAC Checksum */}
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="flex items-center gap-2">
                    <FileCheck2 className={`w-4 h-4 ${payment.isChecksumVerified ? 'text-emerald-600' : 'text-amber-600'}`} />
                    <div>
                      <span className="font-semibold text-slate-800">Chữ ký số Webhook (HMAC SHA-256)</span>
                      <p className="text-[11px] text-slate-500">
                        {payment.isChecksumVerified
                          ? 'Đã xác thực chữ ký SHA-256 hợp lệ với CHECKSUM_KEY'
                          : 'Chưa xác thực hoặc chữ ký webhook không trùng khớp'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      payment.isChecksumVerified
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                        : 'bg-rose-100 text-rose-800 border-rose-200'
                    }`}
                  >
                    {payment.isChecksumVerified ? 'Hợp lệ' : 'Chưa đạt'}
                  </span>
                </div>

                {/* Idempotency & Dedupe Indicator */}
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="flex items-center gap-2">
                    <Database className="w-4 h-4 text-brand-600" />
                    <div>
                      <span className="font-semibold text-slate-800">Khóa Idempotency (Chống xử lý trùng)</span>
                      <p className="text-[11px] text-slate-500">
                        Xử lý webhook duy nhất 1 lần dựa trên payOS orderCode & transaction reference
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-200">
                    Đã khóa 1-lần
                  </span>
                </div>
              </div>
            </div>

            {/* Standard 5-Step Order & Payment Timeline */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Quy trình Thanh toán & Chuyển giao P05
                </h4>
                <span className="text-[11px] text-slate-400 font-mono">Giờ ICT (UTC+7)</span>
              </div>

              <div className="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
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
                            {step.step}
                          </span>
                          <span className="text-[11px] text-slate-400 font-mono">{step.time}</span>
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
                            {step.note}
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
                Giao diện không hiển thị CHECKSUM_KEY, API_KEY hoặc raw webhook payload. Mọi hành động giả lập chỉ diễn ra trong bộ nhớ cục bộ UI (P04 Prototype).
              </p>
            </div>
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between text-xs">
            <span className="text-slate-400 text-[11px]">
              P04 UI Prototype • payOS Test Mode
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
  );
}

