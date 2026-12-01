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
      <div className="space-y-4 border-b border-slate-200/80 pb-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-500">Mã đơn hàng:</span>
            <div className="h-5 w-32 bg-slate-200 rounded-none animate-pulse" />
          </div>
          <div className="skeleton-badge w-24 bg-slate-200 animate-pulse" />
        </div>

        {/* 3 Step Track: Static step labels + pulsing step indicators */}
        <div className="grid grid-cols-3 gap-2 pt-1 text-center">
          <div className="flex flex-col items-center space-y-1.5">
            <div className="w-7 h-7 rounded-none bg-slate-200 animate-pulse" />
            <span className="text-[11px] font-medium text-slate-600">Thanh toán</span>
          </div>
          <div className="flex flex-col items-center space-y-1.5">
            <div className="w-7 h-7 rounded-none bg-slate-200 animate-pulse" />
            <span className="text-[11px] font-medium text-slate-600">Chuẩn bị sản phẩm</span>
          </div>
          <div className="flex flex-col items-center space-y-1.5">
            <div className="w-7 h-7 rounded-none bg-slate-200 animate-pulse" />
            <span className="text-[11px] font-medium text-slate-600">Đã giao</span>
          </div>
        </div>

        <div className="h-10 bg-slate-50/80 border border-slate-100 rounded-none" />
      </div>

      {/* 2. ZIP Delivery Card Skeleton */}
      <div className="space-y-3 border-b border-slate-200/80 pb-5">
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
          <span className="text-xs font-semibold text-slate-700">Dữ liệu bàn giao (.ZIP)</span>
          <span className="text-xs text-slate-400 animate-pulse">Đang kiểm tra...</span>
        </div>
        <div className="py-2.5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-none bg-slate-200 shrink-0 animate-pulse" />
            <div className="space-y-1.5">
              <div className="h-4 w-40 bg-slate-200 rounded-none animate-pulse" />
              <div className="h-3 w-56 bg-slate-100 rounded-none animate-pulse" />
            </div>
          </div>
        </div>
      </div>

      {/* 3. Order Summary Skeleton */}
      <div className="space-y-4 border-b border-slate-200/80 pb-5">
        <div className="border-b border-slate-200/80 pb-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Thông tin thanh toán & Đơn hàng
          </h4>
        </div>
        <div className="space-y-2 animate-pulse">
          <div className="h-4 w-full bg-slate-200 rounded-none" />
          <div className="h-4 w-3/4 bg-slate-200 rounded-none" />
          <div className="h-3 w-40 bg-slate-100 rounded-none" />
        </div>
      </div>

      {/* 4. Product Info Skeleton */}
      <div className="space-y-3 border-b border-slate-200/80 pb-5">
        <div className="border-b border-slate-200/80 pb-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Thông tin & Hướng dẫn sử dụng
          </h4>
        </div>
        <div className="h-10 border-b border-slate-100" />
        <div className="h-10 border-b border-slate-100" />
      </div>

      {/* 5. Support Section - 100% Static Real UI */}
      <footer className="pt-2 text-center space-y-1.5">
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
