'use client';

import React, { useState } from 'react';
import {
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  ShieldAlert,
  ClipboardPaste,
  Check,
  ArrowRight,
  Loader2,
  Info,
  Scale,
} from 'lucide-react';
import { AdminConfirmDialog } from '@/components/AdminDialog';

interface CustomerWalletRefundTabProps {
  csrfToken?: string | null;
  onRefundSuccess?: () => void;
  onNavigateToLedger?: () => void;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function CustomerWalletRefundTab({
  csrfToken,
  onRefundSuccess,
  onNavigateToLedger,
}: CustomerWalletRefundTabProps) {
  const [orderId, setOrderId] = useState('');
  const [reason, setReason] = useState('');
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [pastedFeedback, setPastedFeedback] = useState(false);

  const cleanOrderId = orderId.trim();
  const cleanReason = reason.trim();
  const isOrderIdValid = UUID_REGEX.test(cleanOrderId);
  const isReasonValid = cleanReason.length >= 5;
  const isFormValid = isOrderIdValid && isReasonValid;

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setOrderId(text.trim());
        setPastedFeedback(true);
        setTimeout(() => setPastedFeedback(false), 1500);
      }
    } catch {
      // Permission or unsupported fallback
    }
  };

  const handleOpenConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid) return;
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsConfirmOpen(true);
  };

  const handleExecuteRefund = async () => {
    setIsSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await fetch(
        `/api/admin/wallet/orders/${encodeURIComponent(cleanOrderId)}/refund`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(csrfToken ? { 'x-csrf-token': csrfToken } : {}),
          },
          body: JSON.stringify({ reason: cleanReason }),
        },
      );
      const json = await res.json();

      if (!res.ok || json.error) {
        const code = json?.error?.code || 'REFUND_FAILED';
        let friendly = json?.error?.message;
        if (!friendly) {
          switch (code) {
            case 'WALLET_ADMIN_UNAVAILABLE':
              friendly = 'Dịch vụ ví tạm thời không khả dụng trên hệ thống.';
              break;
            case 'ORDER_NOT_FOUND':
              friendly = 'Không tìm thấy đơn hàng với mã UUID đã cung cấp.';
              break;
            case 'INVALID_ORDER_STATE':
              friendly = 'Đơn hàng không ở trạng thái đủ điều kiện hoàn tiền ví.';
              break;
            case 'WALLET_ALREADY_REFUNDED':
              friendly = 'Đơn hàng này đã được hoàn tiền ví trước đó.';
              break;
            case 'INVALID_PAYMENT_METHOD':
              friendly = 'Đơn hàng không được thanh toán bằng số dư ví PhoStore.';
              break;
            default:
              friendly = `Lỗi xử lý hoàn tiền (${code}). Vui lòng kiểm tra lại trạng thái đơn hàng.`;
          }
        }
        throw new Error(friendly);
      }

      setSuccessMessage(
        `Đã hoàn tiền đơn hàng ${cleanOrderId} thành công vào ví khách hàng.`,
      );
      setOrderId('');
      setReason('');
      setIsConfirmOpen(false);
      if (onRefundSuccess) onRefundSuccess();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Lỗi xử lý hoàn tiền.');
      setIsConfirmOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Success Notification */}
      {successMessage && (
        <div className="rounded-2xl border-l-4 border-emerald-500 border border-slate-200 dark:border-slate-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                Thao tác hoàn tiền thành công
              </h4>
              <p className="text-xs text-emerald-800/90 dark:text-emerald-300/90 mt-0.5">
                {successMessage}
              </p>
            </div>
          </div>
          {onNavigateToLedger && (
            <button
              type="button"
              onClick={onNavigateToLedger}
              className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:underline shrink-0"
            >
              <span>Xem sổ cái giao dịch</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Error Notification */}
      {errorMessage && (
        <div className="rounded-2xl border-l-4 border-rose-500 border border-slate-200 dark:border-slate-800 bg-rose-50/70 dark:bg-rose-950/30 p-4 sm:p-5 flex items-start gap-3 shadow-2xs">
          <AlertCircle className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-sm font-bold text-rose-900 dark:text-rose-200">
              Không thể thực hiện hoàn tiền
            </h4>
            <p className="text-xs text-rose-800/90 dark:text-rose-300/90 mt-0.5">
              {errorMessage}
            </p>
          </div>
        </div>
      )}

      {/* 2-Column Operational Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Form */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 shadow-2xs space-y-5">
          <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400">
              <RotateCcw className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                Hoàn tiền đơn hàng vào ví khách hàng
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Chỉ dành cho đơn hàng thanh toán bằng số dư ví PhoStore đủ điều kiện.
              </p>
            </div>
          </div>

          <form onSubmit={handleOpenConfirm} className="space-y-4">
            {/* Field 1: Order ID (UUID) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="refund-order-id"
                  className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                >
                  Mã ID đơn hàng (UUID) <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={handlePasteClipboard}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 dark:text-brand-400 hover:underline"
                >
                  {pastedFeedback ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" />
                      <span>Đã dán</span>
                    </>
                  ) : (
                    <>
                      <ClipboardPaste className="h-3 w-3" />
                      <span>Dán từ clipboard</span>
                    </>
                  )}
                </button>
              </div>

              <div className="relative">
                <input
                  id="refund-order-id"
                  type="text"
                  required
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  placeholder="Ví dụ: 123e4567-e89b-12d3-a456-426614174000"
                  className={`w-full min-h-[44px] rounded-xl border bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder-slate-400 shadow-2xs focus:outline-hidden ${
                    cleanOrderId
                      ? isOrderIdValid
                        ? 'border-emerald-500 focus:ring-1 focus:ring-emerald-500'
                        : 'border-rose-400 focus:ring-1 focus:ring-rose-500'
                      : 'border-slate-200 dark:border-slate-800 focus:border-brand-500'
                  }`}
                />
              </div>

              {cleanOrderId && !isOrderIdValid && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400">
                  Mã ID đơn hàng phải có định dạng chuẩn UUID (36 ký tự).
                </p>
              )}
            </div>

            {/* Field 2: Reason */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="refund-reason"
                  className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                >
                  Lý do hoàn tiền <span className="text-rose-500">*</span>
                </label>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {cleanReason.length}/500 ký tự
                </span>
              </div>

              <textarea
                id="refund-reason"
                required
                rows={4}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Nhập lý do hoàn tiền cụ thể (ví dụ: Nhà cung cấp hết hàng, khách yêu cầu hủy đơn, không giao được tài khoản)..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 shadow-2xs focus:border-brand-500 focus:outline-hidden"
              />
              {cleanReason && cleanReason.length < 5 && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400">
                  Lý do hoàn tiền phải có ít nhất 5 ký tự.
                </p>
              )}
            </div>

            {/* Submit Action */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={!isFormValid || isSubmitting}
                className="w-full min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-95 text-xs sm:text-sm font-bold text-white shadow-2xs transition disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-2"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Xác nhận hoàn tiền vào ví khách hàng</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Operational Guidelines & Safety */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-6 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200/80 dark:border-slate-800">
            <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              Quy tắc & Cảnh báo an toàn
            </h4>
          </div>

          <div className="space-y-3.5 text-xs text-slate-600 dark:text-slate-300">
            <div className="flex items-start gap-2.5">
              <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[10px]">
                1
              </div>
              <p className="leading-relaxed">
                <strong className="text-slate-900 dark:text-slate-100">Chỉ dành cho đơn WALLET:</strong> Biểu mẫu này chỉ áp dụng hoàn tiền cho các đơn hàng ban đầu được thanh toán bằng số dư ví PhoStore.
              </p>
            </div>

            <div className="flex items-start gap-2.5">
              <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[10px]">
                2
              </div>
              <p className="leading-relaxed">
                <strong className="text-slate-900 dark:text-slate-100">Cộng tiền tự động:</strong> Khi xác nhận, số tiền gốc của đơn hàng sẽ được cộng tức thời vào ví khách hàng và tự động ghi nhận một bút toán <code className="font-mono text-[11px] bg-slate-200/60 dark:bg-slate-800 px-1 py-0.5 rounded">WALLET_REFUND</code>.
              </p>
            </div>

            <div className="flex items-start gap-2.5">
              <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[10px]">
                3
              </div>
              <p className="leading-relaxed">
                <strong className="text-slate-900 dark:text-slate-100">Tính chất bất biến:</strong> Bút toán sổ cái một khi đã sinh ra không thể xóa hoặc sửa thủ công để đảm bảo tính toàn vẹn tài chính.
              </p>
            </div>

            <div className="flex items-start gap-2.5">
              <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[10px]">
                4
              </div>
              <p className="leading-relaxed">
                <strong className="text-slate-900 dark:text-slate-100">Chống lặp thao tác:</strong> Mỗi đơn hàng chỉ có thể được hoàn tiền thành công duy nhất một lần. Hệ thống tự động từ chối nếu đơn đã được hoàn trả.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Modal Dialog */}
      <AdminConfirmDialog
        isOpen={isConfirmOpen}
        onClose={() => !isSubmitting && setIsConfirmOpen(false)}
        onConfirm={handleExecuteRefund}
        title="Xác nhận hoàn tiền đơn hàng vào ví"
        description="Hành động này sẽ cộng số dư hoàn trả vào ví khách hàng và ghi một bút toán đối soát bất biến vào sổ cái."
        intent="danger"
        confirmText={isSubmitting ? 'Đang xử lý...' : 'Xác nhận hoàn tiền'}
        cancelText="Hủy bỏ"
        isLoading={isSubmitting}
        details={
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">Mã đơn hàng:</span>
              <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                {cleanOrderId}
              </span>
            </div>
            <div className="flex flex-col py-1">
              <span className="text-slate-500">Lý do hoàn tiền:</span>
              <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5 italic">
                &quot;{cleanReason}&quot;
              </p>
            </div>
          </div>
        }
      />
    </div>
  );
}
