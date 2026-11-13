'use client';

import React from 'react';
import { HelpCircle } from 'lucide-react';

export function CustomerOrderSkeleton() {
  return (
    <div
      className="space-y-4 sm:space-y-5"
      aria-busy="true"
      aria-label="Đang tải thông tin đơn hàng"
    >
      {/* 1. Status Banner with 3-Step Progress */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-500">Mã đơn hàng:</span>
            <div className="h-5 w-32 bg-slate-200 rounded animate-pulse" />
          </div>
          <div className="h-6 w-24 bg-slate-200 rounded-full animate-pulse" />
        </div>

        {/* 3 Step Track: Static step labels + pulsing step indicators */}
        <div className="grid grid-cols-3 gap-2 pt-1 text-center">
          <div className="flex flex-col items-center space-y-1">
            <div className="w-7 h-7 rounded-full bg-slate-200 animate-pulse" />
            <span className="text-[11px] font-medium text-slate-600">1. Khởi tạo</span>
          </div>
          <div className="flex flex-col items-center space-y-1">
            <div className="w-7 h-7 rounded-full bg-slate-200 animate-pulse" />
            <span className="text-[11px] font-medium text-slate-600">2. Thanh toán</span>
          </div>
          <div className="flex flex-col items-center space-y-1">
            <div className="w-7 h-7 rounded-full bg-slate-200 animate-pulse" />
            <span className="text-[11px] font-medium text-slate-600">3. Bàn giao</span>
          </div>
        </div>

        <div className="h-10 bg-slate-50 border border-slate-100 rounded-xl" />
      </div>

      {/* 2. ZIP Delivery Card Skeleton */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
          <span className="text-xs font-semibold text-slate-700">Dữ liệu bàn giao (.ZIP)</span>
          <span className="text-xs text-slate-400 animate-pulse">Đang kiểm tra...</span>
        </div>
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-200 shrink-0 animate-pulse" />
            <div className="space-y-1.5">
              <div className="h-4 w-40 bg-slate-200 rounded animate-pulse" />
              <div className="h-3 w-56 bg-slate-100 rounded animate-pulse" />
            </div>
          </div>
        </div>
      </div>

      {/* 3. Order Summary Skeleton */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 space-y-4">
        <div className="border-b border-slate-100 pb-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Thông tin thanh toán & Đơn hàng
          </h4>
        </div>
        <div className="space-y-2 animate-pulse">
          <div className="h-4 w-full bg-slate-200 rounded" />
          <div className="h-4 w-3/4 bg-slate-200 rounded" />
          <div className="h-3 w-40 bg-slate-100 rounded" />
        </div>
        <div className="h-14 bg-slate-50 rounded-xl border border-slate-100" />
      </div>

      {/* 4. Product Info Skeleton */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 space-y-3">
        <div className="border-b border-slate-100 pb-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Thông tin & Hướng dẫn sử dụng
          </h4>
        </div>
        <div className="h-12 bg-slate-50 rounded-xl border border-slate-100" />
        <div className="h-12 bg-slate-50 rounded-xl border border-slate-100" />
      </div>

      {/* 5. Support Section - 100% Static Real UI */}
      <footer className="rounded-2xl bg-white/70 border border-slate-200/80 p-4 text-center space-y-1.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
          <span>Hỗ trợ đơn hàng</span>
        </div>
        <p className="text-xs text-slate-500 leading-relaxed max-w-md mx-auto">
          Nếu bạn cần giải đáp hoặc hỗ trợ về đơn hàng, vui lòng quay lại Telegram Bot để nhắn tin trực tiếp.
        </p>
      </footer>
    </div>
  );
}
