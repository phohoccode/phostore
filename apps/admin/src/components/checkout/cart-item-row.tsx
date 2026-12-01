'use client';

import React from 'react';
import Link from 'next/link';
import { Trash2, Plus, Minus, ArrowRight, Zap, RefreshCw, Clock, QrCode } from 'lucide-react';
import { CategoryBadge } from '@/components/Badge';
import { formatVnd, type CartQuoteLine } from '@/lib/checkout-client';
import type { CartItem, CheckoutDraft } from '@/lib/cart-context';

interface CartItemRowProps {
  item: CartItem;
  index: number;
  serverLine?: CartQuoteLine;
  checkoutDraft: CheckoutDraft | null;
  isMultiItem: boolean;
  checkingItemId: string | null;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onRemoveItem: (productId: string) => void;
  onCheckoutSingle: (productId: string) => void;
}

export function CartItemRow({
  item,
  index,
  serverLine,
  checkoutDraft,
  isMultiItem,
  checkingItemId,
  onUpdateQuantity,
  onRemoveItem,
  onCheckoutSingle,
}: CartItemRowProps) {
  const unitPrice = serverLine ? serverLine.unitPriceVnd : item.priceVnd;
  const lineTotal = serverLine ? serverLine.lineTotalVnd : item.priceVnd * item.quantity;
  const maxStock = serverLine?.availableStock;

  return (
    <div className="py-5 first:pt-0 last:pb-0 space-y-3.5 transition">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-none bg-brand-50 text-brand-700 font-bold text-xs border border-brand-200/80">
            #{index + 1}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 mb-1">
              <CategoryBadge
                label={item.categoryName || 'Sản phẩm số'}
                maxWidthClass="max-w-full"
                className="uppercase tracking-wider text-[10px]"
              />
            </div>
            <Link
              href={`/products/${item.slug}`}
              className="text-sm sm:text-base font-bold text-slate-900 hover:text-brand-600 transition block leading-snug break-words line-clamp-2"
            >
              {item.title}
            </Link>
            {item.purchaseInputs && (
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                {item.purchaseInputs.customerEmail && (
                  <CategoryBadge
                    label={`Email: ${item.purchaseInputs.customerEmail}`}
                    maxWidthClass="max-w-full"
                    className="font-mono text-[10px]"
                  />
                )}
                {item.purchaseInputs.slotMonths && (
                  <CategoryBadge
                    label={`${item.purchaseInputs.slotMonths} tháng`}
                    maxWidthClass="max-w-full"
                    className="text-[10px]"
                  />
                )}
                {item.purchaseInputs.customerAccounts &&
                  item.purchaseInputs.customerAccounts.length > 0 && (
                    <CategoryBadge
                      label={`${item.purchaseInputs.customerAccounts.length} tài khoản`}
                      maxWidthClass="max-w-full"
                      className="text-[10px]"
                    />
                  )}
              </div>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-2 sm:gap-3 text-xs text-slate-500">
              <span>
                Đơn giá:{' '}
                <strong className="text-slate-700 font-semibold tabular-nums">
                  {formatVnd(unitPrice)}
                </strong>
              </span>
              {typeof maxStock === 'number' && (
                <span className="text-[11px] text-emerald-600 font-medium">
                  (Còn lại: {maxStock})
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-5 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
          <div className="flex shrink-0 items-center rounded-[var(--control-radius)] bg-slate-50/70 ring-1 ring-inset ring-slate-200">
            <button
              type="button"
              onClick={() => onUpdateQuantity(item.productId, item.quantity - 1)}
              disabled={item.quantity <= 1}
              className="control-icon-compact flex items-center justify-center text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-30 disabled:hover:bg-transparent transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand-500"
              aria-label="Giảm số lượng"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-8 text-center text-xs font-bold text-slate-800 tabular-nums">
              {item.quantity}
            </span>
            <button
              type="button"
              onClick={() => onUpdateQuantity(item.productId, item.quantity + 1)}
              disabled={
                item.quantity >= 100 || (typeof maxStock === 'number' && item.quantity >= maxStock)
              }
              className="control-icon-compact flex items-center justify-center text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-30 disabled:hover:bg-transparent transition focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand-500"
              aria-label="Tăng số lượng"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <div className="min-w-0 text-right sm:min-w-[90px]">
            <span className="block text-sm sm:text-base font-bold text-slate-900 tabular-nums [overflow-wrap:anywhere]">
              {formatVnd(lineTotal)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onRemoveItem(item.productId)}
            className="control-icon-compact flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
            aria-label="Xóa sản phẩm"
            title="Xóa khỏi giỏ hàng"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {checkoutDraft?.paymentToken && checkoutDraft.productId === item.productId ? (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2.5 border-t border-dashed border-slate-100">
          <div className="flex items-center gap-1.5 text-xs text-amber-700 font-medium">
            <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
            <span>Có đơn hàng đang chờ thanh toán</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 justify-between sm:justify-end w-full sm:w-auto">
            <button
              type="button"
              onClick={() => onCheckoutSingle(item.productId)}
              className="control-text text-xs text-slate-500 hover:text-slate-800 underline px-1 justify-center shrink-0"
            >
              Tạo đơn mới
            </button>
            <Link
              href={`/checkout/${checkoutDraft.paymentToken}`}
              className="control !h-auto min-h-[2.75rem] py-2 inline-flex items-center justify-center gap-1.5 bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 text-center"
            >
              <QrCode className="h-3.5 w-3.5 shrink-0" />
              <span>Xem đơn chờ thanh toán</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </Link>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between sm:justify-end gap-3 pt-2.5 border-t border-dashed border-slate-100">
          <button
            type="button"
            onClick={() => onCheckoutSingle(item.productId)}
            disabled={maxStock === 0 || checkingItemId !== null}
            aria-busy={checkingItemId === item.productId}
            className="control w-full sm:w-auto inline-flex items-center justify-center gap-1.5 bg-brand-500 hover:bg-brand-600 active:bg-brand-700 text-white px-4 text-xs font-semibold transition disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            {maxStock === 0 ? (
              <span>Tạm hết hàng</span>
            ) : checkingItemId === item.productId ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                <span>Đang kiểm tra sản phẩm...</span>
              </>
            ) : (
              <>
                <Zap className="h-3.5 w-3.5" />
                <span>
                  {isMultiItem ? 'Thanh toán riêng sản phẩm này' : 'Thanh toán sản phẩm này'}
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
