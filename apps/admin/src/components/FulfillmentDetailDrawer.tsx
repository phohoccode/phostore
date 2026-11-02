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
  Lock,
  RefreshCw,
  AlertOctagon,
  Package,
  PackageCheck,
  PackageX,
  Send,
  CheckCheck,
  HelpCircle,
  KeyRound,
  FileText,
  RotateCw,
} from 'lucide-react';
import { FulfillmentUiRow } from '@/types/dashboard-view';
import {
  formatCurrencyVnd,
  formatDateTimeVi,
  PURCHASE_STATE_META,
  DELIVERY_STATE_META,
  FULFILLMENT_DECISION_META,
  COMPLIANCE_STATUS_META,
} from '@/lib/formatters';
import {
  PurchaseStatusBadge,
  DeliveryStatusBadge,
  ComplianceBadge,
} from './StatusBadge';

interface FulfillmentDetailDrawerProps {
  fulfillment: FulfillmentUiRow | null;
  isOpen: boolean;
  onClose: () => void;
  onSimulateRetryDeliveryDemo?: (id: string) => void;
  onSimulateResolveReconcileDemo?: (id: string) => void;
}

export function FulfillmentDetailDrawer({
  fulfillment,
  isOpen,
  onClose,
  onSimulateRetryDeliveryDemo,
  onSimulateResolveReconcileDemo,
}: FulfillmentDetailDrawerProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [demoFeedback, setDemoFeedback] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !fulfillment) return null;

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(fulfillment.publicCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyRef = () => {
    if (fulfillment.supplierRef) {
      navigator.clipboard?.writeText(fulfillment.supplierRef);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2000);
    }
  };

  const isReconciling = fulfillment.purchaseState === 'RECONCILING';
  const isPurchaseFailed = fulfillment.purchaseState === 'PURCHASE_FAILED';
  const isDeliveryFailed = fulfillment.deliveryState === 'DELIVERY_FAILED';
  const isDeliveryUncertain = fulfillment.deliveryState === 'DELIVERY_UNCERTAIN';
  const isPolicyBlocked = fulfillment.safeReasonCode === 'POLICY_BLOCKED_STARS_REQUIRED';

  const decisionMeta = fulfillment.decisionGuidance
    ? FULFILLMENT_DECISION_META[fulfillment.decisionGuidance]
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
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="font-mono text-base font-bold text-slate-900">
                  {fulfillment.publicCode}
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
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 uppercase">
                  Mô phỏng TEST
                </span>
              </div>
              <p className="text-xs text-slate-400 flex items-center gap-1">
                <Clock className="w-3 h-3 text-slate-400" />
                Cập nhật (ICT): {formatDateTimeVi(fulfillment.updatedAt)}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <PurchaseStatusBadge status={fulfillment.purchaseState} />
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng chi tiết vận hành"
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {/* Demo Notice Feedback Toast */}
            {demoFeedback && (
              <div className="p-3.5 rounded-xl bg-brand-50 border border-brand-200 text-xs text-brand-900 flex items-start justify-between gap-2 shadow-xs">
                <span>{demoFeedback}</span>
                <button
                  type="button"
                  onClick={() => setDemoFeedback(null)}
                  className="text-brand-600 hover:text-brand-800 font-bold"
                >
                  Đóng
                </button>
              </div>
            )}

            {/* Platform Compliance Callout if Policy Blocked */}
            {isPolicyBlocked && (
              <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-300 ring-1 ring-amber-200 space-y-2">
                <div className="flex items-center gap-2 text-amber-950 font-bold text-xs">
                  <AlertOctagon className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Cảnh báo tuân thủ: Bán hàng số trong Telegram Bot</span>
                </div>
                <p className="text-xs text-amber-900/90 leading-relaxed">
                  Đơn hàng thanh toán bằng payOS VietQR trong chat bot bị hệ thống gắn cờ <code className="font-mono bg-amber-100 px-1 py-0.5 rounded font-bold">PLATFORM_COMPLIANCE_BLOCKED</code> theo quy định Telegram Stars. Worker tự động bị khóa, không được gửi lệnh mua sang nhà cung cấp cho đến khi có xác nhận tuân thủ.
                </p>
              </div>
            )}

            {/* Decision Guidance Box for Reconciling / Incident Cases */}
            {decisionMeta && fulfillment.needsAttention && (
              <div
                className={`p-4 rounded-2xl border ring-1 space-y-2.5 ${
                  decisionMeta.warningLevel === 'danger'
                    ? 'bg-rose-50/90 border-rose-300 ring-rose-200'
                    : 'bg-amber-50/90 border-amber-300 ring-amber-200'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-xs">
                  <ShieldAlert
                    className={`w-4 h-4 shrink-0 ${
                      decisionMeta.warningLevel === 'danger' ? 'text-rose-600' : 'text-amber-700'
                    }`}
                  />
                  <span
                    className={
                      decisionMeta.warningLevel === 'danger' ? 'text-rose-950' : 'text-amber-950'
                    }
                  >
                    Hướng dẫn xử lý vận hành: {decisionMeta.title}
                  </span>
                </div>
                <p
                  className={`text-xs leading-relaxed ${
                    decisionMeta.warningLevel === 'danger' ? 'text-rose-900' : 'text-amber-900'
                  }`}
                >
                  {decisionMeta.instruction}
                </p>

                {/* Specific Action Buttons / Mock Controls */}
                <div className="pt-2 flex flex-wrap gap-2">
                  {isReconciling && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (onSimulateResolveReconcileDemo) onSimulateResolveReconcileDemo(fulfillment.id);
                          setDemoFeedback('Mô phỏng: Đã đối soát xác nhận đơn thành công trên cổng SumiStore. (Dữ liệu demo)');
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-xs transition-colors"
                      >
                        Mô phỏng: Đã đối soát trên portal SumiStore → Cho phép giao
                      </button>
                      <button
                        type="button"
                        disabled
                        title="Nguyên tắc P00 ARCHITECTURE cấm gửi lại lệnh mua POST khi chưa rõ trạng thái để tránh trừ tiền kép"
                        className="px-3.5 py-1.5 rounded-xl bg-slate-100 border border-slate-300 text-slate-400 text-xs font-semibold cursor-not-allowed"
                      >
                        Thử mua lại từ SumiStore (BỊ KHÓA)
                      </button>
                    </>
                  )}

                  {isDeliveryFailed && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (onSimulateRetryDeliveryDemo) onSimulateRetryDeliveryDemo(fulfillment.id);
                          setDemoFeedback('Mô phỏng: Đã kích hoạt job gửi lại tin nhắn bot Telegram (Retry Delivery). Không mua lại hàng mới!');
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-xs transition-colors"
                      >
                        Mô phỏng: Gửi lại tin nhắn bot (Retry Delivery)
                      </button>
                      <button
                        type="button"
                        disabled
                        title="Key đã được mua thành công và lưu mã hóa; cấm mua lại sản phẩm mới"
                        className="px-3.5 py-1.5 rounded-xl bg-slate-100 border border-slate-300 text-slate-400 text-xs font-semibold cursor-not-allowed"
                      >
                        Mua lại từ SumiStore (CẤM: Tránh mất tiền trùng)
                      </button>
                    </>
                  )}

                  {isDeliveryUncertain && (
                    <button
                      type="button"
                      onClick={() => {
                        if (onSimulateRetryDeliveryDemo) onSimulateRetryDeliveryDemo(fulfillment.id);
                        setDemoFeedback('Mô phỏng: Đã kiểm tra hội thoại và gửi lại tin nhắn an toàn.');
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-xs transition-colors"
                    >
                      Mô phỏng: Xác nhận chưa nhận & gửi lại
                    </button>
                  )}

                  {isPurchaseFailed && (
                    <button
                      type="button"
                      disabled
                      title="Chờ endpoint backend hoàn tiền P04/P05 cung cấp"
                      className="px-3.5 py-1.5 rounded-xl bg-rose-100 border border-rose-300 text-rose-800 text-xs font-semibold cursor-not-allowed"
                    >
                      Chuyển sang hoàn tiền qua payOS (Chờ API)
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Primary Order & Fulfillment Card */}
            <div className="rounded-2xl border border-slate-200 p-4 space-y-3.5 bg-white">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-brand-600" />
                  Thông tin Sản phẩm & Vận hành
                </span>
                <span className="text-xs font-mono font-bold text-brand-700 bg-brand-50 px-2.5 py-1 rounded-lg border border-brand-200">
                  {formatCurrencyVnd(fulfillment.amountVnd)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-400 text-[11px]">Sản phẩm:</span>
                  <p className="font-semibold text-slate-800 line-clamp-2 mt-0.5">
                    {fulfillment.productTitle}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px]">Số lượng & Thanh toán:</span>
                  <p className="font-semibold text-slate-800 mt-0.5">
                    {fulfillment.quantity} gói • {fulfillment.paymentState}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px]">Khách Telegram:</span>
                  <p className="font-mono font-semibold text-slate-800 mt-0.5">
                    {fulfillment.customerTg}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px]">Mã yêu cầu SumiStore:</span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <code className="font-mono text-xs text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded">
                      {fulfillment.supplierRef || 'Chưa khởi tạo'}
                    </code>
                    {fulfillment.supplierRef && (
                      <button
                        type="button"
                        onClick={handleCopyRef}
                        title="Sao chép mã đối tác"
                        className="text-slate-400 hover:text-slate-600"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                    )}
                    {copiedRef && <span className="text-[10px] text-emerald-600">Đã chép</span>}
                  </div>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px]">Trạng thái mua hàng:</span>
                  <div className="mt-1">
                    <PurchaseStatusBadge status={fulfillment.purchaseState} />
                  </div>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px]">Trạng thái giao tin bot:</span>
                  <div className="mt-1">
                    <DeliveryStatusBadge status={fulfillment.deliveryState} />
                  </div>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px]">Số lần worker thử:</span>
                  <p className="font-medium text-slate-700 mt-0.5">
                    {fulfillment.attempts} lần
                  </p>
                </div>
                <div>
                  <span className="text-slate-400 text-[11px]">Thời gian giao (ICT):</span>
                  <p className="font-medium text-slate-700 mt-0.5">
                    {fulfillment.deliveredAt ? formatDateTimeVi(fulfillment.deliveredAt) : 'Chưa giao'}
                  </p>
                </div>
              </div>

              {/* Safe Reason Code if failed/reconciling */}
              {fulfillment.safeReasonCode && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                  <span className="font-mono font-bold text-slate-700">
                    Mã lỗi: {fulfillment.safeReasonCode}
                  </span>
                  {fulfillment.safeReasonMessage && (
                    <p className="text-[11px] text-slate-600">
                      {fulfillment.safeReasonMessage}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Security & Privacy Invariant Banner (Encrypted At Rest) */}
            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-2">
              <div className="flex items-center gap-2 text-slate-800 font-bold text-xs">
                <Lock className="w-4 h-4 text-brand-600 shrink-0" />
                <span>Bảo mật Dữ liệu Nội dung Giao hàng (Encrypted At Rest)</span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Nội dung sản phẩm (mã key bản quyền, link mời, token kích hoạt) được mã hóa tự động bằng khóa đối xứng trên máy chủ PostgreSQL và gửi trực tiếp vào tin nhắn bí mật của khách hàng. Giao diện quản trị <strong>tuyệt đối không hiển thị nội dung tài khoản/mật khẩu dạng văn bản thuần</strong> để bảo vệ quyền riêng tư người dùng.
              </p>
            </div>

            {/* Standard 5-Step Fulfillment Timeline with Branching */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Tiến trình Vận hành Đơn hàng
                </h4>
                <span className="text-[11px] text-slate-400 font-mono">Giờ ICT (UTC+7)</span>
              </div>

              <div className="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                {fulfillment.timeline.map((step, idx) => {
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

            {/* Quick Cross-Screen Links */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-500 text-[11px]">Xem thêm liên kết:</span>
              <div className="flex items-center gap-3">
                <Link
                  href={`/orders`}
                  onClick={onClose}
                  className="font-medium text-brand-600 hover:text-brand-700 hover:underline inline-flex items-center gap-1"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Trang Đơn hàng
                </Link>
                <Link
                  href={`/payments?search=${fulfillment.publicCode}`}
                  onClick={onClose}
                  className="font-medium text-brand-600 hover:text-brand-700 hover:underline inline-flex items-center gap-1"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  Đối soát Thanh toán
                </Link>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between text-xs">
            <span className="text-slate-400 text-[11px]">
              P05 UI Prototype • Mock Fulfillment Operations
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

