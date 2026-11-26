'use client';

import React, { useState } from 'react';
import {
  Tag,
  Copy,
  Check,
  Eye,
  Edit,
  Power,
  Calendar,
  Layers,
  Users,
  ShieldAlert,
} from 'lucide-react';
import type { AdminDiscountCode } from '@sumistore/contracts';
import { formatShortDateTimeVi } from '@/lib/formatters';
import { formatVnd } from '@/lib/checkout-client';
import {
  DiscountStatusBadge,
  DiscountVisibilityBadge,
  DiscountValueBadge,
  DiscountScopeBadge,
} from './discount-status-badge';

interface DiscountTableProps {
  items: AdminDiscountCode[];
  onViewDetail: (item: AdminDiscountCode) => void;
  onEdit: (item: AdminDiscountCode) => void;
  onToggleActive: (item: AdminDiscountCode) => void;
}

export function DiscountTable({
  items,
  onViewDetail,
  onEdit,
  onToggleActive,
}: DiscountTableProps) {
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      // ignore clipboard error
    }
  };

  return (
    <>
      {/* Desktop Table View */}
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <th scope="col" className="py-3 px-4">
                Mã giảm giá
              </th>
              <th scope="col" className="py-3 px-4">
                Mức giảm
              </th>
              <th scope="col" className="py-3 px-4">
                Phạm vi áp dụng
              </th>
              <th scope="col" className="py-3 px-4">
                Trạng thái
              </th>
              <th scope="col" className="py-3 px-4">
                Chế độ
              </th>
              <th scope="col" className="py-3 px-4">
                Thời hạn
              </th>
              <th scope="col" className="py-3 px-4">
                Đã dùng / Giới hạn
              </th>
              <th scope="col" className="py-3 px-4">
                Phiên bản
              </th>
              <th scope="col" className="py-3 px-4 text-right">
                Thao tác
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {items.map((item) => {
              const usedCount = item.usage.reserved + item.usage.redeemed;
              const limitDisplay =
                item.totalUsageLimit !== null ? item.totalUsageLimit : 'Không giới hạn';
              const isLocked = item.usage.reserved > 0 || item.usage.redeemed > 0;

              return (
                <tr
                  key={item.id}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                >
                  {/* Code */}
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm text-brand-600 dark:text-brand-400 tracking-wider">
                        {item.code}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyCode(item.code)}
                        title="Sao chép mã"
                        className="control-icon-compact text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors justify-center"
                      >
                        {copiedCode === item.code ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    {item.minOrderVnd > 0 && (
                      <span className="text-[11px] text-slate-400 block mt-0.5">
                        Đơn tối thiểu: {formatVnd(item.minOrderVnd)}
                      </span>
                    )}
                  </td>

                  {/* Value */}
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <DiscountValueBadge
                      discountType={item.discountType}
                      discountValue={item.discountValue}
                      maxDiscountVnd={item.maxDiscountVnd}
                    />
                  </td>

                  {/* Scope */}
                  <td className="py-3.5 px-4">
                    <DiscountScopeBadge scope={item.scope} scopeIds={item.scopeIds} />
                  </td>

                  {/* Status */}
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <DiscountStatusBadge code={item} />
                  </td>

                  {/* Visibility */}
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <DiscountVisibilityBadge visibility={item.visibility} />
                  </td>

                  {/* Validity */}
                  <td className="py-3.5 px-4 whitespace-nowrap text-[11px] text-slate-500 space-y-0.5">
                    <div>
                      <span className="text-slate-400">Từ:</span>{' '}
                      <span className="text-slate-700 dark:text-slate-300 font-medium">
                        {formatShortDateTimeVi(item.startsAt)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">Đến:</span>{' '}
                      <span className="text-slate-700 dark:text-slate-300 font-medium">
                        {item.expiresAt ? formatShortDateTimeVi(item.expiresAt) : 'Vô thời hạn'}
                      </span>
                    </div>
                  </td>

                  {/* Usage */}
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div className="text-slate-800 dark:text-slate-200 font-semibold tabular-nums">
                      {usedCount}{' '}
                      <span className="text-slate-400 font-normal">/ {limitDisplay}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 tabular-nums">
                      {item.usage.redeemed} đã xong • {item.usage.reserved} giữ chỗ
                    </div>
                  </td>

                  {/* Revision */}
                  <td className="py-3.5 px-4 whitespace-nowrap text-slate-500 text-[11px]">
                    <span className="font-mono text-slate-700 dark:text-slate-300 font-bold">
                      v{item.revision}
                    </span>
                  </td>

                  {/* Actions */}
                  <td className="py-3.5 px-4 whitespace-nowrap text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onViewDetail(item)}
                        title="Xem chi tiết"
                        className="control-icon-compact border border-slate-200 dark:border-slate-700 text-slate-600 hover:text-slate-900 hover:bg-slate-50 dark:text-slate-400 dark:hover:text-slate-200 transition-colors justify-center"
                        aria-label={`Xem chi tiết mã ${item.code}`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onEdit(item)}
                        title={isLocked ? 'Sửa trạng thái (quy tắc đã khóa)' : 'Chỉnh sửa'}
                        className="control-icon-compact border border-slate-200 dark:border-slate-700 text-slate-600 hover:text-slate-900 hover:bg-slate-50 dark:text-slate-400 dark:hover:text-slate-200 transition-colors justify-center"
                        aria-label={`Chỉnh sửa mã ${item.code}`}
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleActive(item)}
                        title={item.isActive ? 'Tạm tắt mã giảm giá' : 'Kích hoạt lại mã'}
                        className={`control-icon-compact border transition-colors justify-center ${
                          item.isActive
                            ? 'border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-800/80 dark:text-rose-400 dark:hover:bg-rose-950/40'
                            : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50 dark:border-emerald-800/80 dark:text-emerald-400 dark:hover:bg-emerald-950/40'
                        }`}
                        aria-label={item.isActive ? 'Tạm tắt mã' : 'Kích hoạt mã'}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards View */}
      <div className="lg:hidden space-y-3 lg:p-3">
        {items.map((item) => {
          const usedCount = item.usage.reserved + item.usage.redeemed;
          const limitDisplay =
            item.totalUsageLimit !== null ? item.totalUsageLimit : 'Không giới hạn';
          const isLocked = item.usage.reserved > 0 || item.usage.redeemed > 0;

          return (
            <div
              key={item.id}
              className="bg-white/70 dark:bg-slate-900/70 rounded-none border border-slate-200/70 dark:border-slate-800 p-4 space-y-3 shadow-none"
            >
              {/* Header: Code & Status */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-base text-brand-600 dark:text-brand-400 tracking-wider">
                    {item.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(item.code)}
                    className="control-icon-compact text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 justify-center"
                  >
                    {copiedCode === item.code ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-slate-400 text-[10px]">v{item.revision}</span>
                  <DiscountStatusBadge code={item} />
                </div>
              </div>

              {/* Value and Visibility */}
              <div className="flex items-center justify-between border-t border-slate-100 dark:border-slate-800/80 pt-2 text-xs">
                <div>
                  <span className="text-[11px] text-slate-400 block">Mức giảm:</span>
                  <DiscountValueBadge
                    discountType={item.discountType}
                    discountValue={item.discountValue}
                    maxDiscountVnd={item.maxDiscountVnd}
                  />
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-slate-400 block">Chế độ:</span>
                  <DiscountVisibilityBadge visibility={item.visibility} />
                </div>
              </div>

              {/* Scope & Usage */}
              <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-none">
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase">Phạm vi</span>
                  <DiscountScopeBadge scope={item.scope} scopeIds={item.scopeIds} />
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase">Đã dùng</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {usedCount} / {limitDisplay}
                  </span>
                </div>
              </div>

              {/* Validity period */}
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>
                  Từ: <strong>{formatShortDateTimeVi(item.startsAt)}</strong>
                </span>
                <span>
                  Đến: <strong>{item.expiresAt ? formatShortDateTimeVi(item.expiresAt) : 'Vô thời hạn'}</strong>
                </span>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center sm:justify-end sm:w-auto w-full gap-2 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                <button
                  type="button"
                  onClick={() => onViewDetail(item)}
                  className="control inline-flex sm:w-auto w-full items-center gap-1.5 px-3 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Chi tiết</span>
                </button>
                <button
                  type="button"
                  onClick={() => onEdit(item)}
                  className="control inline-flex sm:w-auto w-full items-center gap-1.5 px-3 text-xs font-semibold text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/60 hover:bg-brand-100 transition"
                >
                  <Edit className="w-3.5 h-3.5" />
                  <span>Chỉnh sửa</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleActive(item)}
                  className={`control inline-flex sm:w-auto w-full items-center gap-1.5 px-3 text-xs font-semibold transition ${
                    item.isActive
                      ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100'
                      : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>{item.isActive ? 'Tạm tắt' : 'Kích hoạt'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
