'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Tag,
  Copy,
  Check,
  Calendar,
  Lock,
  Globe,
  Users,
  Layers,
  Clock,
  ShieldCheck,
  Edit,
  Power,
  Info,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { Portal } from '@/components/Portal';
import { useScrollLock } from '@/lib/scroll-lock';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import type { AdminDiscountCode } from '@sumistore/contracts';
import { formatDateTimeVi } from '@/lib/formatters';
import { formatVnd } from '@/lib/checkout-client';
import {
  DiscountStatusBadge,
  DiscountVisibilityBadge,
  DiscountValueBadge,
  DiscountScopeBadge,
} from './discount-status-badge';

interface DiscountDetailDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  code: AdminDiscountCode | null;
  onEdit: (code: AdminDiscountCode) => void;
  onToggleActive: (code: AdminDiscountCode) => void;
}

export function DiscountDetailDrawer({
  isOpen,
  onClose,
  code,
  onEdit,
  onToggleActive,
}: DiscountDetailDrawerProps) {
  const copy = useAdminClipboard();
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  useScrollLock(isOpen);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !code) return null;

  const handleCopyCode = async () => {
    if (await copy(code.code)) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const handleCopyId = async () => {
    if (await copy(code.id)) {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  const totalUsed = code.usage.reserved + code.usage.redeemed;
  const remainingQuota =
    code.totalUsageLimit !== null ? Math.max(0, code.totalUsageLimit - totalUsed) : null;

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label={`Chi tiết mã giảm giá: ${code.code}`}
      >
        {/* Backdrop */}
        <div
          role="presentation"
          className="absolute inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs dark:backdrop-blur-sm animate-dialog-backdrop cursor-pointer"
          onClick={onClose}
        />

        <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
          <div className="w-full sm:w-screen sm:max-w-xl max-h-[90vh] sm:max-h-full sm:h-full bg-white dark:bg-slate-900 shadow-2xl dark:shadow-[-20px_0_50px_rgba(0,0,0,0.85)] flex flex-col border-t border-slate-200 dark:border-slate-700/80 sm:border-t-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-700/80 dark:ring-1 dark:ring-white/10 rounded-t-2xl sm:rounded-none relative overflow-hidden">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
              {/* Mobile Drag Handle Indicator */}
              <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
              <div className="flex items-center justify-between w-full">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      Chi tiết mã giảm giá
                    </h3>
                    <span className="inline-flex whitespace-nowrap shrink-0 items-center gap-1 text-[11px] font-medium text-brand-800 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/40 border border-brand-200 dark:border-brand-800 px-2 py-0.5 rounded-full">
                      Phiên bản v{code.revision}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[220px]">
                      {code.id}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyId}
                      title="Sao chép ID mã giảm giá"
                      className="p-0.5 rounded text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {copiedId && (
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                        Đã chép!
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Đóng bảng chi tiết"
                  data-dialog-initial-focus
                  className="p-1.5 rounded-xl text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all hover:scale-105 active:scale-95"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/50 dark:bg-slate-950/20">
              {/* Highlight Card: Mã & Mức giảm */}
              <div className="rounded-2xl border border-brand-200/70 dark:border-brand-900/60 p-4 space-y-3 bg-gradient-to-br from-brand-50/50 via-white to-slate-50/40 dark:from-brand-950/30 dark:via-slate-800/60 dark:to-slate-900/40 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300">
                    Mã khuyến mãi
                  </span>
                  <div className="flex items-center gap-1.5">
                    <DiscountVisibilityBadge visibility={code.visibility} />
                    <DiscountStatusBadge code={code} />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="font-mono text-2xl sm:text-3xl font-extrabold tracking-wider text-slate-900 dark:text-slate-100">
                    {code.code}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-700 transition"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Đã chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Sao chép</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="pt-2 border-t border-brand-100/60 dark:border-brand-900/40 flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Mức chiết khấu:</span>
                  <DiscountValueBadge
                    discountType={code.discountType}
                    discountValue={code.discountValue}
                    maxDiscountVnd={code.maxDiscountVnd}
                  />
                </div>
              </div>

              {/* CARD 1: SỐ LIỆU SỬ DỤNG THỰC TẾ */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 space-y-3.5 bg-white dark:bg-slate-800/50 shadow-xs">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    Số liệu sử dụng (Server Verified)
                  </h4>
                  <span className="text-[11px] text-slate-400 font-mono">
                    Revision v{code.revision}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-center">
                    <span className="text-[11px] text-slate-400 block mb-0.5">Đã thanh toán</span>
                    <span className="text-lg sm:text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {code.usage.redeemed}
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">đơn hoàn tất</span>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-center">
                    <span className="text-[11px] text-slate-400 block mb-0.5">Đang giữ chỗ</span>
                    <span className="text-lg sm:text-xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                      {code.usage.reserved}
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">chờ thanh toán</span>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-center">
                    <span className="text-[11px] text-slate-400 block mb-0.5">Đã giải phóng</span>
                    <span className="text-lg sm:text-xl font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                      {code.usage.released}
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">hủy / hết hạn</span>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/70 text-xs space-y-2">
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>Tổng lượt đã tiêu thụ:</span>
                    <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
                      {totalUsed}{' '}
                      {code.totalUsageLimit !== null
                        ? `/ ${code.totalUsageLimit}`
                        : '(Không giới hạn)'}
                    </strong>
                  </div>

                  {code.totalUsageLimit !== null && (
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <span>Hạn ngạch còn lại:</span>
                      <strong className="text-brand-600 dark:text-brand-400 tabular-nums">
                        {remainingQuota} lượt
                      </strong>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>Giới hạn mỗi khách hàng:</span>
                    <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
                      {code.perCustomerLimit !== null
                        ? `${code.perCustomerLimit} lượt / tài khoản`
                        : 'Không giới hạn'}
                    </strong>
                  </div>
                </div>
              </div>

              {/* CARD 2: ĐIỀU KIỆN ÁP DỤNG */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 space-y-3.5 bg-white dark:bg-slate-800/50 shadow-xs">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  Điều kiện & Phạm vi
                </h4>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden text-xs">
                  <div className="p-3 flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Đơn hàng tối thiểu:</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                      {code.minOrderVnd > 0 ? formatVnd(code.minOrderVnd) : 'Không yêu cầu (0 ₫)'}
                    </span>
                  </div>

                  <div className="p-3 flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Phạm vi áp dụng:</span>
                    <DiscountScopeBadge scope={code.scope} scopeIds={code.scopeIds} />
                  </div>

                  <div className="p-3 flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Thời gian bắt đầu:</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                      {formatDateTimeVi(code.startsAt)}
                    </span>
                  </div>

                  <div className="p-3 flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Thời gian kết thúc:</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                      {code.expiresAt ? formatDateTimeVi(code.expiresAt) : 'Vô thời hạn'}
                    </span>
                  </div>
                </div>
              </div>

              {/* CARD 3: NHẬT KÝ HỆ THỐNG */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 space-y-3.5 bg-white dark:bg-slate-800/50 shadow-xs">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  Nhật ký hệ thống (Audit Trail)
                </h4>

                <div className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/70 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span>Người tạo:</span>
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      {code.createdBy || 'Hệ thống'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span>Ngày tạo:</span>
                    <span className="tabular-nums text-slate-700 dark:text-slate-300">
                      {formatDateTimeVi(code.createdAt)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span>Người cập nhật:</span>
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      {code.updatedBy || 'Hệ thống'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span>Lần cập nhật cuối:</span>
                    <span className="tabular-nums text-slate-700 dark:text-slate-300">
                      {formatDateTimeVi(code.updatedAt)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onToggleActive(code)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border transition ${
                  code.isActive
                    ? 'border-rose-200 text-rose-700 bg-rose-50 hover:bg-rose-100 dark:border-rose-800 dark:text-rose-300 dark:bg-rose-950/40'
                    : 'border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 dark:border-emerald-800 dark:text-emerald-300 dark:bg-emerald-950/40'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{code.isActive ? 'Tạm tắt mã' : 'Kích hoạt lại'}</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 transition-colors"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEdit(code);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-xs font-semibold text-white shadow-xs transition-colors active:scale-95"
                >
                  <Edit className="w-3.5 h-3.5" />
                  <span>Chỉnh sửa</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Portal>
  );
}
