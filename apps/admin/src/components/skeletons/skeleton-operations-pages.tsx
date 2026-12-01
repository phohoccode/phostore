'use client';

import React from 'react';
import { KpiCardSkeleton, TablePaginationSkeleton } from './skeleton-primitives';

/**
 * 4. PAYMENTS PAGE & TABLE SKELETON
 */
export function PaymentsTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div
      className="rounded-none bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải danh sách thanh toán"
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50/50 dark:bg-slate-800/40 border-b border-slate-200/70 dark:border-slate-800 text-slate-500 font-semibold uppercase text-[11px] tracking-wider whitespace-nowrap">
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Mã đơn</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Sản phẩm</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Mã giao dịch payOS</th>
              <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Số tiền</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Trạng thái</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Thời gian</th>
              <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700">
            {Array.from({ length: rows }).map((_, i) => (
              <tr key={i}>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
                </td>
                <td className="py-2.5 px-3.5">
                  <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded-none" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded-none" />
                </td>
                <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                  <div className="h-4 w-20 bg-slate-200 dark:bg-slate-700 rounded-none ml-auto" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded-none" />
                </td>
                <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                  <div className="h-4 w-14 bg-slate-100 dark:bg-slate-800 rounded-none ml-auto" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <TablePaginationSkeleton variant="attached" />
    </div>
  );
}

export function PaymentsLoadingSkeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <KpiCardSkeleton key={i} />
        ))}
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-none">
            <div className="control-compact w-24 bg-white dark:bg-slate-900" />
            <div className="control-compact w-36 bg-slate-200/60 dark:bg-slate-700/60" />
          </div>
          <div className="h-4 w-32 bg-slate-100 dark:bg-slate-800 rounded-none" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="form-field min-w-[240px] max-w-sm flex-1 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800" />
          <div className="flex items-center gap-2 justify-between">
            <div className="form-field w-40 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800" />
            <div className="form-field w-32 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800" />
          </div>
        </div>
      </div>

      <PaymentsTableSkeleton rows={8} />
    </div>
  );
}

/**
 * 5. FULFILLMENT PAGE & TABLE SKELETON
 */
export function FulfillmentTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div
      className="rounded-none bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải danh sách vận hành đơn"
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50/50 dark:bg-slate-800/40 border-b border-slate-200/70 dark:border-slate-800 text-slate-500 font-semibold uppercase text-[11px] tracking-wider whitespace-nowrap">
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Mã đơn</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Sản phẩm</th>
              <th scope="col" className="py-2.5 px-3.5 text-center whitespace-nowrap">SL</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Mua từ nguồn</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Giao hàng</th>
              <th scope="col" className="py-2.5 px-3.5 whitespace-nowrap">Thời gian</th>
              <th scope="col" className="py-2.5 px-3.5 text-right whitespace-nowrap">Chi tiết</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700">
            {Array.from({ length: rows }).map((_, i) => (
              <tr key={i}>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
                </td>
                <td className="py-2.5 px-3.5">
                  <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded-none" />
                </td>
                <td className="py-2.5 px-3.5 text-center">
                  <div className="h-4 w-6 bg-slate-200 dark:bg-slate-700 rounded-none mx-auto" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="skeleton-badge w-28 bg-slate-100 dark:bg-slate-800" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
                </td>
                <td className="py-2.5 px-3.5 whitespace-nowrap">
                  <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800 rounded-none" />
                </td>
                <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                  <div className="h-4 w-14 bg-slate-100 dark:bg-slate-800 rounded-none ml-auto" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <TablePaginationSkeleton variant="attached" />
    </div>
  );
}

export function FulfillmentLoadingSkeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <KpiCardSkeleton key={i} />
        ))}
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-none">
            <div className="control-compact w-36 bg-white dark:bg-slate-900" />
            <div className="control-compact w-40 bg-slate-200/60 dark:bg-slate-700/60" />
          </div>
          <div className="h-4 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="form-field min-w-[240px] max-w-sm flex-1 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800" />
          <div className="flex items-center gap-2">
            <div className="form-field w-40 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800" />
            <div className="form-field w-32 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800" />
          </div>
        </div>
      </div>

      <FulfillmentTableSkeleton rows={8} />
    </div>
  );
}

/**
 * 8. ANNOUNCEMENTS ADMIN PAGE & TABLE SKELETON
 */
export function AnnouncementsAdminTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div
      className="space-y-4 animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải danh sách thông báo quản trị"
    >
      <div className="hidden md:block bg-white/70 dark:bg-slate-900/70 rounded-none border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-[11px] font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                <th scope="col" className="px-4 py-3">Tiêu đề & Nội dung</th>
                <th scope="col" className="px-4 py-3">Phân loại</th>
                <th scope="col" className="px-4 py-3">Vị trí</th>
                <th scope="col" className="px-4 py-3">Trạng thái</th>
                <th scope="col" className="px-4 py-3">Độ ưu tiên</th>
                <th scope="col" className="px-4 py-3">Lịch trình hiển thị</th>
                <th scope="col" className="px-4 py-3">Phiên bản</th>
                <th scope="col" className="px-4 py-3 text-right">Tác vụ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700">
              {Array.from({ length: rows }).map((_, i) => (
                <tr key={i}>
                  <td className="px-4 py-3.5 max-w-[280px] space-y-1">
                    <div className="h-4 w-48 bg-slate-200 dark:bg-slate-700 rounded-none" />
                    <div className="h-3 w-56 bg-slate-100 dark:bg-slate-800 rounded-none" />
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="skeleton-badge w-20 bg-slate-100 dark:bg-slate-800" />
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="skeleton-badge w-16 bg-slate-100 dark:bg-slate-800" />
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="h-3.5 w-6 bg-slate-200 dark:bg-slate-700 rounded-none" />
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap space-y-1">
                    <div className="h-3 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
                    <div className="h-3 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <div className="h-3.5 w-8 bg-slate-100 dark:bg-slate-800 rounded-none" />
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5 ml-auto">
                      <div className="control-icon-compact bg-slate-100 dark:bg-slate-800" />
                      <div className="control-icon-compact bg-slate-100 dark:bg-slate-800" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <TablePaginationSkeleton variant="attached" />
      </div>

      <div className="md:hidden space-y-3">
        {Array.from({ length: Math.min(rows, 4) }).map((_, i) => (
          <div
            key={i}
            className="p-4 rounded-none border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 shadow-none space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="h-4 w-44 bg-slate-200 dark:bg-slate-700 rounded-none" />
              <div className="skeleton-badge w-20 bg-slate-100 dark:bg-slate-800" />
            </div>
            <div className="h-3 w-full bg-slate-100 dark:bg-slate-800 rounded-none" />
            <div className="h-2.5 w-3/4 bg-slate-100 dark:bg-slate-800 rounded-none" />
            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="skeleton-badge w-16 bg-slate-100 dark:bg-slate-800" />
              <div className="h-7 w-20 bg-slate-100 dark:bg-slate-800 rounded-none" />
            </div>
          </div>
        ))}
      </div>

      <div className="md:hidden">
        <TablePaginationSkeleton variant="standalone" />
      </div>
    </div>
  );
}

export function AnnouncementsAdminLoadingSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-5 animate-pulse" role="status" aria-busy="true" aria-label="Đang tải thông báo quản trị">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="form-field min-w-[240px] max-w-sm flex-1 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700" />
        <div className="flex items-center gap-2 flex-wrap">
          <div className="form-field w-32 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700" />
          <div className="form-field w-32 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700" />
          <div className="form-field w-32 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700" />
          <div className="h-4 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
        </div>
      </div>

      <AnnouncementsAdminTableSkeleton rows={rows} />
    </div>
  );
}

/**
 * 7. WALLET PAGE SKELETON
 */
export function WalletLoadingSkeleton() {
  return (
    <div
      className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 lg:gap-6 items-stretch animate-pulse"
      role="status"
      aria-busy="true"
      aria-label="Đang tải danh sách ví nhà cung cấp"
    >
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="rounded-none border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 p-5 shadow-none space-y-4 h-full flex flex-col justify-between"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-none bg-slate-200 dark:bg-slate-700 shrink-0" />
              <div className="h-4 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
            </div>
            <div className="skeleton-badge w-20 bg-slate-200 dark:bg-slate-700" />
          </div>

          <div className="space-y-1.5 py-1">
            <div className="h-3 w-28 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-8 w-44 bg-slate-200 dark:bg-slate-700 rounded-none" />
          </div>

          <div className="h-4 w-48 bg-slate-100 dark:bg-slate-800/60 rounded-none" />

          <div className="border-t border-slate-100 dark:border-slate-800 pt-3 flex items-center justify-between">
            <div className="h-3 w-36 bg-slate-100 dark:bg-slate-800/60 rounded-none" />
            <div className="control-compact w-24 bg-slate-200 dark:bg-slate-700" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * 7B. CUSTOMER WALLETS ADMIN PAGE SKELETON
 */
export function CustomerWalletsLoadingSkeleton() {
  const tabWidths = ['w-36', 'w-36', 'w-28', 'w-28'];
  return (
    <div className="space-y-6 animate-pulse" role="status" aria-busy="true" aria-label="Đang tải quản lý ví khách hàng">
      <div className="border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center space-x-1 sm:space-x-2 overflow-x-auto pb-px">
          {tabWidths.map((wClass, idx) => (
            <div
              key={idx}
              className={`control-tab flex items-center gap-2 px-3.5 sm:px-4 border-b-2 shrink-0 ${
                idx === 0 ? 'border-brand-500 bg-brand-50/40 dark:bg-brand-950/20' : 'border-transparent'
              }`}
            >
              <div className="h-4 w-4 rounded-none bg-slate-200 dark:bg-slate-700 shrink-0" />
              <div className={`h-3.5 ${wClass} rounded-none ${idx === 0 ? 'bg-slate-200 dark:bg-slate-700' : 'bg-slate-100 dark:bg-slate-800'}`} />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2">
            <div className="h-4 w-32 bg-slate-200 dark:bg-slate-700 rounded-none" />
            <div className="h-6 w-20 bg-slate-100 dark:bg-slate-800 rounded-none" />
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="form-field min-w-[170px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
            <div className="form-field min-w-[210px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
            <div className="control w-24 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800" />
          </div>
        </div>

        <div className="rounded-none border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
          <div className="h-11 bg-slate-50 dark:bg-slate-800/50" />
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="grid grid-cols-2 sm:flex sm:items-center sm:justify-between p-4 gap-3 sm:gap-4">
              <div className="h-4 w-full sm:w-28 rounded-none bg-slate-200 dark:bg-slate-800" />
              <div className="h-4 w-full sm:w-24 rounded-none bg-slate-200 dark:bg-slate-800" />
              <div className="hidden sm:block h-4 w-20 rounded-none bg-slate-200 dark:bg-slate-800" />
              <div className="hidden sm:block h-4 w-20 rounded-none bg-slate-200 dark:bg-slate-800" />
              <div className="skeleton-badge w-24 bg-slate-200 dark:bg-slate-800" />
              <div className="h-4 w-24 sm:w-28 justify-self-end sm:justify-self-auto rounded-none bg-slate-200 dark:bg-slate-800" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * 8. SETTINGS PAGE SKELETON
 */
export function SettingsTabsSkeleton({
  activeTab = 'system',
}: {
  activeTab?: 'system' | 'bot-content';
}) {
  return (
    <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 animate-pulse">
      <div
        className={`control-tab min-w-0 gap-2 px-4 border-b-2 -mb-px ${
          activeTab === 'system' ? 'border-brand-500' : 'border-transparent'
        }`}
      >
        <div className="w-4 h-4 shrink-0 rounded-none bg-slate-200 dark:bg-slate-700" />
        <div className="h-3.5 w-24 sm:w-28 bg-slate-200 dark:bg-slate-700 rounded-none" />
      </div>
      <div
        className={`control-tab min-w-0 gap-2 px-4 border-b-2 -mb-px ${
          activeTab === 'bot-content' ? 'border-brand-500' : 'border-transparent'
        }`}
      >
        <div className="w-4 h-4 shrink-0 rounded-none bg-slate-200 dark:bg-slate-700" />
        <div className="h-3.5 w-32 sm:w-36 bg-slate-100 dark:bg-slate-800 rounded-none" />
      </div>
    </div>
  );
}

export function SettingsLoadingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" role="status" aria-busy="true" aria-label="Đang tải cài đặt hệ thống">
      <section className="space-y-2.5">
        <div className="h-3.5 w-36 bg-slate-200 dark:bg-slate-700 rounded-none" />
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-none divide-y divide-slate-100 dark:divide-slate-800">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="p-4 sm:px-5 flex items-center justify-between gap-4">
              <div className="space-y-1.5 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="h-3.5 w-36 max-w-full bg-slate-200 dark:bg-slate-700 rounded-none" />
                  <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
                </div>
                <div className="h-3 w-full max-w-[26rem] bg-slate-100 dark:bg-slate-800 rounded-none" />
              </div>
              <div className="h-6 w-11 rounded-none bg-slate-200 dark:bg-slate-700 shrink-0" />
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-700 rounded-none" />
          <div className="h-6 w-28 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-none" />
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-none divide-y divide-slate-100 dark:divide-slate-800">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="h-3.5 w-24 bg-slate-200 dark:bg-slate-700 rounded-none" />
                  <div className="skeleton-badge w-24 bg-slate-100 dark:bg-slate-800" />
                </div>
                <div className="h-3 w-full max-w-[28rem] bg-slate-100 dark:bg-slate-800 rounded-none" />
                <div className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5">
                  <div className="h-3 w-40 bg-slate-100 dark:bg-slate-800 rounded-none" />
                  <div className="h-3 w-36 bg-slate-100 dark:bg-slate-800 rounded-none" />
                </div>
              </div>
              <div className="w-full md:w-auto flex flex-wrap md:flex-nowrap items-center justify-between md:justify-end gap-3 shrink-0">
                <div className="h-9 w-full md:w-[196px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-none" />
                <div className="flex items-center justify-end gap-3 ml-auto md:ml-0 shrink-0">
                  <div className="h-3.5 w-28 md:w-[148px] bg-slate-100 dark:bg-slate-800 rounded-none" />
                  <div className="h-6 w-11 rounded-none bg-slate-200 dark:bg-slate-700 shrink-0" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2.5">
        <div className="h-3.5 w-36 bg-slate-200 dark:bg-slate-700 rounded-none" />
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-none">
          <div className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="h-3.5 w-48 max-w-full bg-slate-200 dark:bg-slate-700 rounded-none" />
              <div className="h-3 w-full max-w-[20rem] bg-slate-100 dark:bg-slate-800 rounded-none" />
            </div>
            <div className="h-9 w-20 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-none shrink-0" />
          </div>
        </div>
      </section>

      <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3.5">
        <div className="space-y-1">
          <div className="h-3 w-20 bg-slate-200 dark:bg-slate-700 rounded-none" />
          <div className="h-3 w-56 bg-slate-100 dark:bg-slate-800 rounded-none" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="p-3.5 rounded-none border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex items-center gap-3"
            >
              <div className="w-8 h-8 rounded-none bg-slate-200 dark:bg-slate-700 shrink-0" />
              <div className="space-y-1 flex-1">
                <div className="h-3.5 w-16 bg-slate-200 dark:bg-slate-700 rounded-none" />
                <div className="h-2.5 w-28 bg-slate-100 dark:bg-slate-800 rounded-none" />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="h-3 w-44 max-w-full bg-slate-100 dark:bg-slate-800 rounded-none" />

      <div className="rounded-none bg-white/70 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 shadow-none p-4 sm:p-5 flex items-start gap-3">
        <div className="w-10 h-10 rounded-none bg-slate-100 dark:bg-slate-800 shrink-0" />
        <div className="space-y-1.5 flex-1 min-w-0">
          <div className="h-3.5 w-48 max-w-full bg-slate-200 dark:bg-slate-700 rounded-none" />
          <div className="h-3 w-full max-w-[20rem] bg-slate-100 dark:bg-slate-800 rounded-none" />
        </div>
      </div>
    </div>
  );
}
