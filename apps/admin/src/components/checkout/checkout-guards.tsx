'use client';

import React from 'react';
import Link from 'next/link';
import { Lock, LogIn, ShoppingBag, Package, Zap, ArrowRight } from 'lucide-react';
import { CategoryBadge } from '@/components/Badge';
import { formatVnd } from '@/lib/checkout-client';
import type { CartItem } from '@/lib/cart-context';

export function CheckoutAuthGuard() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 font-sans">
      <div className="mx-auto max-w-md text-center py-12 space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-none bg-amber-50 text-amber-600">
          <Lock className="h-7 w-7" />
        </div>
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Yêu cầu đăng nhập tài khoản
          </h2>
          <p className="mt-2 text-xs sm:text-sm text-slate-500 leading-relaxed">
            Để lưu trữ đơn hàng và nhận sản phẩm nhanh chóng, bạn vui lòng đăng nhập trước khi thanh toán.
          </p>
        </div>
        <div className="space-y-3 pt-2">
          <Link
            href={`/login?returnUrl=${encodeURIComponent('/checkout')}`}
            className="control inline-flex w-full items-center justify-center gap-2 bg-slate-900 px-6 text-xs font-semibold text-white hover:bg-slate-800 transition"
          >
            <LogIn className="h-4 w-4" />
            <span>Đăng nhập ngay</span>
          </Link>
          <Link
            href="/cart"
            className="control inline-flex w-full items-center justify-center gap-2 border border-slate-200 bg-white px-5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <span>Quay lại giỏ hàng</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export function CheckoutEmptyCartGuard() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 font-sans">
      <div className="mx-auto max-w-md text-center py-12 space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-none bg-slate-100 text-slate-400">
          <ShoppingBag className="h-7 w-7" />
        </div>
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Giỏ hàng đang trống
          </h2>
          <p className="mt-2 text-xs sm:text-sm text-slate-500 leading-relaxed">
            Bạn chưa có sản phẩm nào để tiến hành thanh toán. Vui lòng chọn sản phẩm bạn muốn mua.
          </p>
        </div>
        <div className="pt-2">
          <Link
            href="/products"
            className="control inline-flex w-full items-center justify-center gap-2 bg-slate-900 px-6 text-xs font-semibold text-white hover:bg-slate-800 transition"
          >
            <Package className="h-4 w-4" />
            <span>Xem danh mục sản phẩm</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

interface CheckoutMultiItemPickerProps {
  items: readonly CartItem[];
  onSelectItem: (productId: string) => void;
}

export function CheckoutMultiItemPicker({ items, onSelectItem }: CheckoutMultiItemPickerProps) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:py-12 sm:px-6 space-y-6 font-sans">
      <div className="border-b border-slate-200/80 pb-5 space-y-3">
        <div className="flex items-center justify-between md:flex-row flex-col gap-4">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500">
            <Link href="/" className="hover:text-slate-800 transition">
              Trang chủ
            </Link>
            <span className="text-slate-300">/</span>
            <Link href="/cart" className="hover:text-slate-800 transition">
              Giỏ hàng
            </Link>
            <span className="text-slate-300">/</span>
            <span className="text-brand-600 font-semibold">Chọn sản phẩm thanh toán</span>
          </nav>
        </div>
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Chọn sản phẩm thanh toán
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            Hiện tại, mỗi đơn hàng áp dụng thanh toán cho một sản phẩm. Các sản phẩm khác trong giỏ hàng vẫn được lưu lại an toàn.
          </p>
        </div>
      </div>

      {/* Flat items list */}
      <div className="divide-y divide-slate-200/80">
        {items.map((item, idx) => (
          <div
            key={item.productId}
            className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3.5 min-w-0 flex-1">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-none bg-brand-50 text-brand-700 font-bold text-xs border border-brand-200/80">
                #{idx + 1}
              </div>
              <div className="min-w-0 flex-1">
                <CategoryBadge
                  label={item.categoryName || 'Sản phẩm số'}
                  maxWidthClass="max-w-full"
                  className="uppercase tracking-wider text-[10px]"
                />
                <h3 className="mt-1 text-sm sm:text-base font-bold text-slate-900 leading-snug">
                  {item.title}
                </h3>
                <div className="mt-1 flex items-center gap-3 text-xs text-slate-500">
                  <span>
                    Số lượng: <strong className="text-slate-800">{item.quantity}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Đơn giá:{' '}
                    <strong className="text-slate-800 tabular-nums">
                      {formatVnd(item.priceVnd)}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 shrink-0">
              <div className="text-left sm:text-right">
                <span className="text-[11px] text-slate-400 block">Thành tiền</span>
                <span className="text-sm sm:text-base font-bold text-brand-700 tabular-nums">
                  {formatVnd(item.priceVnd * item.quantity)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onSelectItem(item.productId)}
                className="control !h-auto min-h-[2.75rem] py-2 inline-flex items-center justify-center gap-1.5 bg-brand-500 hover:bg-brand-600 active:bg-brand-700 text-white px-3.5 sm:px-4 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 text-center"
              >
                <Zap className="h-3.5 w-3.5 shrink-0" />
                <span>Thanh toán riêng sản phẩm này</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
