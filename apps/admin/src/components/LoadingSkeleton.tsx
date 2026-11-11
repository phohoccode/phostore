'use client';

import React from 'react';

/**
 * Basic KPI card skeleton
 */
export function LoadingSkeletonCard() {
  return (
    <div className="rounded-2xl p-5 border border-slate-200/90 bg-white shadow-subtle animate-pulse">
      <div className="flex justify-between items-start">
        <div className="space-y-2.5">
          <div className="h-3.5 w-24 bg-slate-200 rounded-md" />
          <div className="h-7 w-36 bg-slate-200 rounded-lg" />
        </div>
        <div className="w-10 h-10 rounded-xl bg-slate-100" />
      </div>
      <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between">
        <div className="h-3 w-28 bg-slate-100 rounded" />
        <div className="h-3 w-16 bg-slate-100 rounded" />
      </div>
    </div>
  );
}

/**
 * Basic Table skeleton
 */
export function LoadingSkeletonTable({ rows = 5 }: { rows?: number }) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white shadow-subtle overflow-hidden p-4 space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="h-5 w-40 bg-slate-200 rounded animate-pulse" />
        <div className="h-8 w-32 bg-slate-100 rounded-xl animate-pulse" />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between py-3 border-b border-slate-50 animate-pulse">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-slate-100 shrink-0" />
            <div className="space-y-1.5">
              <div className="h-4 w-40 bg-slate-200 rounded" />
              <div className="h-3 w-24 bg-slate-100 rounded" />
            </div>
          </div>
          <div className="h-6 w-24 bg-slate-100 rounded-full" />
          <div className="h-4 w-20 bg-slate-200 rounded" />
          <div className="h-8 w-16 bg-slate-100 rounded-lg" />
        </div>
      ))}
    </div>
  );
}

/**
 * 1. DASHBOARD OVERVIEW SKELETON
 * Exact 1:1 match with Dashboard layout:
 * - 4 Top KPI cards
 * - 2-Column Middle Section (Financial Report + Operational Status)
 * - Recent Orders table section
 */
export function DashboardLoadingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      {/* 4 Core KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl p-5 border border-slate-200/90 bg-white shadow-subtle">
            <div className="flex justify-between items-start">
              <div className="space-y-2">
                <div className="h-3.5 w-24 bg-slate-200 rounded" />
                <div className="h-7 w-32 bg-slate-200 rounded-lg" />
              </div>
              <div className="w-10 h-10 rounded-xl bg-slate-100" />
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between">
              <div className="h-3 w-24 bg-slate-100 rounded" />
            </div>
          </div>
        ))}
      </div>

      {/* Middle Grid: Financial & Operational Status */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Financial Report (col-span-2) */}
        <div className="lg:col-span-2 rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-5 space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div className="h-5 w-56 bg-slate-200 rounded" />
            <div className="h-4 w-28 bg-slate-100 rounded" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-2">
                <div className="h-3 w-28 bg-slate-200 rounded" />
                <div className="h-6 w-24 bg-slate-200 rounded" />
                <div className="h-2.5 w-20 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-100 flex items-center gap-3">
            <div className="w-4 h-4 rounded-full bg-slate-200 shrink-0" />
            <div className="h-3 w-3/4 bg-slate-200 rounded" />
          </div>
        </div>

        {/* Operational Status (col-span-1) */}
        <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-5 space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div className="h-5 w-32 bg-slate-200 rounded" />
            <div className="h-5 w-24 bg-slate-100 rounded-full" />
          </div>
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between py-2 border-b border-slate-50">
                <div className="h-3.5 w-28 bg-slate-200 rounded" />
                <div className="h-5 w-20 bg-slate-100 rounded-full" />
              </div>
            ))}
          </div>
          <div className="pt-2">
            <div className="h-8 w-full bg-slate-100 rounded-xl" />
          </div>
        </div>
      </div>

      {/* Recent Orders Section */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-5 space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <div className="space-y-1">
            <div className="h-4 w-36 bg-slate-200 rounded" />
            <div className="h-3 w-52 bg-slate-100 rounded" />
          </div>
          <div className="h-4 w-28 bg-slate-100 rounded" />
        </div>
        {/* Table skeleton rows */}
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between py-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-100 shrink-0" />
                <div className="space-y-1">
                  <div className="h-3.5 w-32 bg-slate-200 rounded" />
                  <div className="h-3 w-20 bg-slate-100 rounded" />
                </div>
              </div>
              <div className="h-4 w-36 bg-slate-100 rounded hidden sm:block" />
              <div className="h-4 w-24 bg-slate-200 rounded" />
              <div className="h-6 w-20 bg-slate-100 rounded-full" />
              <div className="h-7 w-14 bg-slate-100 rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * 2. ORDERS PAGE & TABLE SKELETON
 * Matches Orders table with Order code, Customer, Product, SL, Amount, Status, Time, and Action
 */
export function OrdersTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-4 animate-pulse">
      {/* Desktop Table View */}
      <div className="hidden md:block rounded-2xl border border-slate-200 bg-white shadow-subtle overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
            <tr>
              <th scope="col" className="py-3 px-4">Mã đơn</th>
              <th scope="col" className="py-3 px-4">Khách hàng</th>
              <th scope="col" className="py-3 px-4">Sản phẩm</th>
              <th scope="col" className="py-3 px-4 text-center">SL</th>
              <th scope="col" className="py-3 px-4">Số tiền</th>
              <th scope="col" className="py-3 px-4">Trạng thái</th>
              <th scope="col" className="py-3 px-4">Thời gian</th>
              <th scope="col" className="py-3 px-4 text-right">Chi tiết</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {Array.from({ length: rows }).map((_, i) => (
              <tr key={i}>
                <td className="py-3.5 px-4">
                  <div className="h-4 w-20 bg-slate-200 rounded" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-3.5 w-24 bg-slate-200 rounded" />
                </td>
                <td className="py-3.5 px-4 space-y-1">
                  <div className="h-3.5 w-36 bg-slate-200 rounded" />
                  <div className="h-2.5 w-16 bg-slate-100 rounded" />
                </td>
                <td className="py-3.5 px-4 text-center">
                  <div className="h-4 w-6 bg-slate-200 rounded mx-auto" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-4 w-20 bg-slate-200 rounded font-semibold" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-5 w-24 bg-slate-100 rounded-full" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-3.5 w-24 bg-slate-100 rounded" />
                </td>
                <td className="py-3.5 px-4 text-right">
                  <div className="h-7 w-16 bg-slate-100 rounded-lg ml-auto" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Card Skeleton */}
      <div className="md:hidden space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-subtle space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-4 w-20 bg-slate-200 rounded" />
              <div className="h-5 w-20 bg-slate-100 rounded-full" />
            </div>
            <div className="space-y-1">
              <div className="h-3.5 w-36 bg-slate-200 rounded" />
              <div className="h-3 w-24 bg-slate-100 rounded" />
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <div className="h-4 w-20 bg-slate-200 rounded" />
              <div className="h-7 w-16 bg-slate-100 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function OrdersLoadingSkeleton({ rows = 8 }: { rows?: number }) {
  return <OrdersTableSkeleton rows={rows} />;
}

/**
 * 3. PRODUCTS PAGE & TABLE SKELETON
 * Matches Products KPI cards + Search/Filter Bar + Products table with 8 columns
 */
export function ProductsTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-4 animate-pulse">
      {/* Desktop Table View */}
      <div className="hidden md:block rounded-2xl border border-slate-200 bg-white shadow-subtle overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
            <tr>
              <th scope="col" className="py-3 px-4">Tên sản phẩm</th>
              <th scope="col" className="py-3 px-4">Danh mục</th>
              <th scope="col" className="py-3 px-4">Giá vốn</th>
              <th scope="col" className="py-3 px-4">Giá bán Bot</th>
              <th scope="col" className="py-3 px-4">Lãi gộp (VND / %)</th>
              <th scope="col" className="py-3 px-4 text-center">Tồn kho</th>
              <th scope="col" className="py-3 px-4">Trạng thái bán</th>
              <th scope="col" className="py-3 px-4 text-right">Tác vụ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {Array.from({ length: rows }).map((_, i) => (
              <tr key={i}>
                <td className="py-3.5 px-4 max-w-xs space-y-1.5">
                  <div className="h-4 w-44 bg-slate-200 rounded" />
                  <div className="h-3 w-28 bg-slate-100 rounded" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-5 w-20 bg-slate-100 rounded-md" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-4 w-20 bg-slate-200 rounded" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-4 w-24 bg-slate-200 rounded font-bold" />
                </td>
                <td className="py-3.5 px-4 space-y-1">
                  <div className="h-4 w-24 bg-slate-200 rounded" />
                  <div className="h-2.5 w-12 bg-slate-100 rounded" />
                </td>
                <td className="py-3.5 px-4 text-center">
                  <div className="h-5 w-12 bg-slate-100 rounded-full mx-auto" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-5 w-20 bg-slate-100 rounded-full" />
                </td>
                <td className="py-3.5 px-4 text-right">
                  <div className="flex items-center justify-end gap-1.5">
                    <div className="w-8 h-8 rounded-xl bg-slate-100" />
                    <div className="h-8 w-16 rounded-xl bg-slate-100" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {/* Pagination footer skeleton */}
        <div className="p-4 border-t border-slate-200 bg-slate-50/60 flex items-center justify-between text-xs">
          <div className="h-3.5 w-44 bg-slate-200 rounded" />
          <div className="flex items-center gap-2">
            <div className="h-8 w-20 bg-slate-100 rounded-xl" />
            <div className="h-8 w-24 bg-slate-100 rounded-xl" />
          </div>
        </div>
      </div>

      {/* Mobile Card Skeleton */}
      <div className="md:hidden space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-subtle space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1.5 flex-1">
                <div className="h-4 w-40 bg-slate-200 rounded" />
                <div className="h-3 w-24 bg-slate-100 rounded" />
              </div>
              <div className="h-5 w-16 bg-slate-100 rounded-full" />
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
              <div className="h-3.5 w-20 bg-slate-200 rounded" />
              <div className="h-3.5 w-20 bg-slate-200 rounded text-right ml-auto" />
            </div>
            <div className="flex items-center justify-between pt-2">
              <div className="h-5 w-16 bg-slate-100 rounded" />
              <div className="h-8 w-20 bg-slate-100 rounded-xl" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ProductsLoadingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      {/* 4 Product KPI Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl p-5 border border-slate-200/90 bg-white shadow-subtle">
            <div className="flex justify-between items-start">
              <div className="space-y-2">
                <div className="h-3.5 w-24 bg-slate-200 rounded" />
                <div className="h-6 w-20 bg-slate-200 rounded-lg" />
              </div>
              <div className="w-9 h-9 rounded-xl bg-slate-100" />
            </div>
            <div className="mt-3 pt-2.5 border-t border-slate-100">
              <div className="h-3 w-28 bg-slate-100 rounded" />
            </div>
          </div>
        ))}
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="h-9 w-64 bg-slate-100 rounded-xl" />
        <div className="flex items-center gap-3">
          <div className="h-9 w-40 bg-slate-100 rounded-xl" />
          <div className="h-9 w-32 bg-slate-100 rounded-xl" />
        </div>
      </div>

      {/* Product Table Skeleton */}
      <ProductsTableSkeleton rows={6} />
    </div>
  );
}

/**
 * 4. PAYMENTS PAGE & TABLE SKELETON
 * Matches Payments KPI cards + Filter Tabs + Payments 8-column table
 */
export function PaymentsTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-4 animate-pulse">
      {/* Desktop Table View */}
      <div className="hidden md:block rounded-2xl border border-slate-200 bg-white shadow-subtle overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
            <tr>
              <th scope="col" className="py-3 px-4">Mã đơn / GD</th>
              <th scope="col" className="py-3 px-4">Khách hàng</th>
              <th scope="col" className="py-3 px-4">Sản phẩm</th>
              <th scope="col" className="py-3 px-4">Số tiền</th>
              <th scope="col" className="py-3 px-4">Trạng thái</th>
              <th scope="col" className="py-3 px-4">Thời gian</th>
              <th scope="col" className="py-3 px-4 text-right">Chi tiết</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {Array.from({ length: rows }).map((_, i) => (
              <tr key={i}>
                <td className="py-3.5 px-4 space-y-1">
                  <div className="h-4 w-24 bg-slate-200 rounded" />
                  <div className="h-3 w-16 bg-slate-100 rounded" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-3.5 w-24 bg-slate-200 rounded" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-4 w-20 bg-slate-200 rounded font-bold" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-5 w-24 bg-slate-100 rounded-full" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-5 w-20 bg-slate-100 rounded-md" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-3.5 w-24 bg-slate-100 rounded" />
                </td>
                <td className="py-3.5 px-4 text-right">
                  <div className="h-7 w-14 bg-slate-100 rounded-lg ml-auto" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Card Skeleton */}
      <div className="md:hidden space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-subtle space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-4 w-24 bg-slate-200 rounded" />
              <div className="h-5 w-20 bg-slate-100 rounded-full" />
            </div>
            <div className="space-y-1">
              <div className="h-3.5 w-32 bg-slate-200 rounded" />
              <div className="h-4 w-24 bg-slate-200 rounded font-bold" />
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <div className="h-3.5 w-24 bg-slate-100 rounded" />
              <div className="h-7 w-14 bg-slate-100 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PaymentsLoadingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl p-5 border border-slate-200/90 bg-white shadow-subtle">
            <div className="flex justify-between items-start">
              <div className="space-y-2">
                <div className="h-3.5 w-28 bg-slate-200 rounded" />
                <div className="h-7 w-32 bg-slate-200 rounded-lg" />
              </div>
              <div className="w-10 h-10 rounded-xl bg-slate-100" />
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100">
              <div className="h-3 w-28 bg-slate-100 rounded" />
            </div>
          </div>
        ))}
      </div>

      {/* Table Skeleton */}
      <PaymentsTableSkeleton rows={6} />
    </div>
  );
}

/**
 * 5. FULFILLMENT PAGE & TABLE SKELETON
 * Matches Fulfillment KPI cards + Filter Bar + Fulfillment 7-column Table
 */
export function FulfillmentTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-4 animate-pulse">
      {/* Desktop Table View */}
      <div className="hidden md:block rounded-2xl border border-slate-200 bg-white shadow-subtle overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
            <tr>
              <th scope="col" className="py-3 px-4">Mã đơn / Kho</th>
              <th scope="col" className="py-3 px-4">Sản phẩm</th>
              <th scope="col" className="py-3 px-4">Mua hàng SumiStore</th>
              <th scope="col" className="py-3 px-4">Giao tin Telegram</th>
              <th scope="col" className="py-3 px-4">Thử lại / Chế độ</th>
              <th scope="col" className="py-3 px-4">Thời gian</th>
              <th scope="col" className="py-3 px-4 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {Array.from({ length: rows }).map((_, i) => (
              <tr key={i}>
                <td className="py-3.5 px-4 space-y-1">
                  <div className="h-4 w-24 bg-slate-200 rounded" />
                  <div className="h-3 w-20 bg-slate-100 rounded" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-3.5 w-40 bg-slate-200 rounded" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-5 w-28 bg-slate-100 rounded-full" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-5 w-24 bg-slate-100 rounded-full" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-4 w-16 bg-slate-100 rounded" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-3.5 w-20 bg-slate-100 rounded" />
                </td>
                <td className="py-3.5 px-4 text-right">
                  <div className="h-7 w-14 bg-slate-100 rounded-lg ml-auto" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Card Skeleton */}
      <div className="md:hidden space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-subtle space-y-3">
            <div className="flex items-center justify-between">
              <div className="h-4 w-20 bg-slate-200 rounded" />
              <div className="h-5 w-24 bg-slate-100 rounded-full" />
            </div>
            <div className="h-3.5 w-36 bg-slate-200 rounded" />
            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <div className="h-5 w-20 bg-slate-100 rounded-full" />
              <div className="h-7 w-14 bg-slate-100 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FulfillmentLoadingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl p-5 border border-slate-200/90 bg-white shadow-subtle">
            <div className="flex justify-between items-start">
              <div className="space-y-2">
                <div className="h-3.5 w-28 bg-slate-200 rounded" />
                <div className="h-7 w-20 bg-slate-200 rounded-lg" />
              </div>
              <div className="w-10 h-10 rounded-xl bg-slate-100" />
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100">
              <div className="h-3 w-24 bg-slate-100 rounded" />
            </div>
          </div>
        ))}
      </div>

      {/* Table Skeleton */}
      <FulfillmentTableSkeleton rows={6} />
    </div>
  );
}

/**
 * 6. CUSTOMERS PAGE & TABLE SKELETON
 * Matches Customers Table layout (Avatar, Telegram handle, orders, total spend, last active, actions)
 */
export function CustomersTableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="space-y-4 animate-pulse">
      {/* Desktop Table View */}
      <div className="hidden md:block rounded-2xl border border-slate-200 bg-white shadow-subtle overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
            <tr>
              <th scope="col" className="py-3 px-4">Khách hàng (Ref)</th>
              <th scope="col" className="py-3 px-4">Telegram Handle</th>
              <th scope="col" className="py-3 px-4">Đơn hàng</th>
              <th scope="col" className="py-3 px-4">Tổng chi tiêu</th>
              <th scope="col" className="py-3 px-4">Giao dịch cuối</th>
              <th scope="col" className="py-3 px-4 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {Array.from({ length: rows }).map((_, i) => (
              <tr key={i}>
                <td className="py-3.5 px-4">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-slate-100 shrink-0" />
                    <div className="space-y-1">
                      <div className="h-3.5 w-28 bg-slate-200 rounded" />
                      <div className="h-2.5 w-16 bg-slate-100 rounded" />
                    </div>
                  </div>
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-3.5 w-24 bg-slate-100 rounded" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-4 w-12 bg-slate-200 rounded" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-4 w-20 bg-slate-200 rounded font-semibold" />
                </td>
                <td className="py-3.5 px-4">
                  <div className="h-3.5 w-24 bg-slate-100 rounded" />
                </td>
                <td className="py-3.5 px-4 text-right">
                  <div className="h-7 w-16 bg-slate-100 rounded-lg ml-auto" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Card Skeleton */}
      <div className="md:hidden space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-subtle space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-full bg-slate-100" />
                <div className="h-3.5 w-24 bg-slate-200 rounded" />
              </div>
              <div className="h-4 w-16 bg-slate-200 rounded" />
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <div className="h-3.5 w-24 bg-slate-100 rounded" />
              <div className="h-7 w-16 bg-slate-100 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CustomersLoadingSkeleton({ rows = 8 }: { rows?: number }) {
  return <CustomersTableSkeleton rows={rows} />;
}

/**
 * 7. WALLET PAGE SKELETON
 * Matches WalletBalanceCard (large dual-panel balance display, freshness badge, thresholds, and info disclaimer)
 */
export function WalletLoadingSkeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      {/* Wallet Balance Card Skeleton */}
      <div className="rounded-2xl border border-slate-200/90 p-5 sm:p-6 bg-white shadow-xs space-y-5">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 shrink-0" />
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <div className="h-4 w-44 bg-slate-200 rounded" />
                <div className="h-5 w-24 bg-slate-100 rounded-full" />
              </div>
              <div className="h-3 w-48 bg-slate-100 rounded" />
            </div>
          </div>
          <div className="h-8 w-28 bg-slate-100 rounded-xl" />
        </div>

        {/* Main Balance Display Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-1">
          <div className="sm:col-span-2 space-y-2">
            <div className="h-3 w-36 bg-slate-200 rounded" />
            <div className="h-9 w-52 bg-slate-200 rounded-lg" />
            <div className="h-3 w-64 bg-slate-100 rounded" />
          </div>
          <div className="sm:border-l sm:border-slate-100 sm:pl-6 space-y-2 flex flex-col justify-center">
            <div className="h-3 w-32 bg-slate-200 rounded" />
            <div className="h-6 w-36 bg-slate-200 rounded" />
            <div className="h-3 w-40 bg-slate-100 rounded" />
          </div>
        </div>

        {/* Info Disclaimer Line */}
        <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
          <div className="w-3.5 h-3.5 rounded-full bg-slate-200 shrink-0" />
          <div className="h-3 w-3/4 bg-slate-100 rounded" />
        </div>
      </div>

      {/* Transaction Notice Skeleton Card */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="h-4 w-52 bg-slate-200 rounded" />
          <div className="h-3 w-20 bg-slate-100 rounded" />
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 flex-1">
            <div className="h-3.5 w-72 bg-slate-200 rounded" />
            <div className="h-3 w-full max-w-lg bg-slate-100 rounded" />
          </div>
          <div className="h-9 w-36 bg-slate-200 rounded-xl shrink-0" />
        </div>
      </div>
    </div>
  );
}

/**
 * 8. SETTINGS PAGE SKELETON
 * Matches Settings security notice banner + 8 feature flags list
 */
export function SettingsLoadingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      {/* Security notice skeleton */}
      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-start gap-3">
        <div className="w-4 h-4 rounded bg-slate-200 shrink-0 mt-0.5" />
        <div className="space-y-1.5 flex-1">
          <div className="h-3.5 w-52 bg-slate-200 rounded" />
          <div className="h-3 w-full bg-slate-100 rounded" />
        </div>
      </div>

      {/* Feature Flags List Skeleton */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle divide-y divide-slate-100 overflow-hidden">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="p-4 sm:p-5 flex items-center justify-between gap-4">
            <div className="space-y-1.5 flex-1">
              <div className="flex items-center gap-2">
                <div className="h-4 w-44 bg-slate-200 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 rounded" />
              </div>
              <div className="h-3 w-72 bg-slate-100 rounded" />
            </div>
            <div className="h-6 w-24 bg-slate-100 rounded-full shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * 9. DRAWER DETAIL LOADING SKELETONS
 * Reusable, pixel-perfect skeleton states for Admin slide-over drawers:
 * - 'order': Order detail drawer
 * - 'resolution': Order resolution & refund drawer
 * - 'customer': Customer profile & order history drawer
 * - 'fulfillment': Fulfillment operations drawer
 * - 'payment': payOS VietQR payment detail drawer
 * - 'form': Product pricing & metadata form drawer
 */

export type DrawerSkeletonType =
  | 'order'
  | 'resolution'
  | 'customer'
  | 'fulfillment'
  | 'payment'
  | 'form';

export function DrawerHeaderSkeleton({ title }: { title?: string }) {
  return (
    <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col bg-slate-50/60 shrink-0 animate-pulse">
      {/* Mobile Drag Handle Indicator */}
      <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
      <div className="flex items-center justify-between w-full">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            {title ? (
              <h3 className="text-base font-bold text-slate-800">{title}</h3>
            ) : (
              <div className="h-5 w-36 bg-slate-200 rounded" />
            )}
            <div className="h-5 w-20 bg-slate-100 rounded-full" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-3.5 w-28 bg-slate-200 rounded" />
            <div className="h-3.5 w-20 bg-slate-100 rounded" />
          </div>
        </div>
        <div className="w-8 h-8 rounded-xl bg-slate-100 shrink-0" />
      </div>
    </div>
  );
}

export function DrawerCardSkeleton({
  hasHeader = true,
  rows = 2,
  columns = 2,
}: {
  hasHeader?: boolean;
  rows?: number;
  columns?: number;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 p-4 space-y-3.5 bg-white shadow-subtle animate-pulse">
      {hasHeader && (
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 rounded bg-slate-200" />
            <div className="h-3.5 w-36 bg-slate-200 rounded" />
          </div>
          <div className="h-6 w-20 bg-slate-100 rounded-lg" />
        </div>
      )}
      <div
        className={`grid grid-cols-1 ${
          columns === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
        } gap-3 text-xs`}
      >
        {Array.from({ length: rows * columns }).map((_, i) => (
          <div key={i} className="space-y-1.5">
            <div className="h-2.5 w-20 bg-slate-200 rounded" />
            <div className="h-3.5 w-32 bg-slate-100 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function DrawerTimelineSkeleton({ steps = 4 }: { steps?: number }) {
  return (
    <div className="space-y-3 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="h-3.5 w-44 bg-slate-200 rounded" />
        <div className="h-3 w-20 bg-slate-100 rounded" />
      </div>
      <div>
        {Array.from({ length: steps }).map((_, i) => {
          const hasPrev = i > 0;
          const hasNext = i < steps - 1;
          return (
            <div key={i} className="relative flex items-stretch gap-2.5">
              <div className="relative w-4 shrink-0 flex justify-center">
                {hasPrev && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-[8px] w-0.5 bg-slate-200"
                  />
                )}
                {hasNext && (
                  <span
                    aria-hidden="true"
                    className="absolute top-[8px] bottom-0 w-0.5 bg-slate-200"
                  />
                )}
                <span className="relative z-10 mt-[1px] flex items-center justify-center w-3.5 h-3.5 rounded-full bg-white shrink-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-200" />
                </span>
              </div>
              <div className={`space-y-1.5 flex-1 ${hasNext ? 'pb-4' : ''}`}>
                <div className="flex items-center justify-between">
                  <div className="h-3.5 w-32 bg-slate-200 rounded" />
                  <div className="h-2.5 w-24 bg-slate-100 rounded" />
                </div>
                <div className="h-3 w-48 bg-slate-100 rounded" />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DrawerDetailLoadingSkeleton({
  type = 'order',
  className = '',
}: {
  type?: DrawerSkeletonType;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-label="Đang tải dữ liệu chi tiết"
      className={`space-y-5 animate-pulse ${className}`}
    >
      <span className="sr-only">Đang tải dữ liệu chi tiết...</span>

      {/* 1. ORDER DETAIL SKELETON */}
      {type === 'order' && (
        <>
          {/* Card 1: Product & Payment Summary */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3.5 bg-white shadow-subtle">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded bg-slate-200" />
                <div className="h-3.5 w-40 bg-slate-200 rounded" />
              </div>
              <div className="h-6 w-24 bg-slate-100 rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="h-2.5 w-16 bg-slate-200 rounded" />
                <div className="h-3.5 w-36 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-18 bg-slate-200 rounded" />
                <div className="h-3.5 w-24 bg-slate-100 rounded" />
              </div>
            </div>
          </div>

          {/* Card 2: Fulfillment & Delivery Status */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white shadow-subtle">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <div className="w-4 h-4 rounded bg-slate-200" />
              <div className="h-3.5 w-36 bg-slate-200 rounded" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 rounded" />
                <div className="h-5 w-20 bg-slate-100 rounded-full" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 rounded" />
                <div className="h-5 w-24 bg-slate-100 rounded-full" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 rounded" />
              </div>
            </div>
          </div>

          {/* Card 3: Customer Info */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white shadow-subtle">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <div className="w-4 h-4 rounded bg-slate-200" />
              <div className="h-3.5 w-32 bg-slate-200 rounded" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 rounded" />
              </div>
            </div>
          </div>

          {/* Section 4: Lifecycle Timeline */}
          <DrawerTimelineSkeleton steps={4} />
        </>
      )}

      {/* 2. RESOLUTION DETAIL SKELETON */}
      {type === 'resolution' && (
        <>
          {/* Card 1: Order Summary */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3.5 bg-white shadow-subtle">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="space-y-1.5">
                <div className="h-2.5 w-16 bg-slate-200 rounded" />
                <div className="h-4 w-32 bg-slate-200 rounded" />
              </div>
              <div className="h-6 w-24 bg-slate-100 rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="h-2.5 w-16 bg-slate-200 rounded" />
                <div className="h-3.5 w-36 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 rounded" />
              </div>
            </div>
          </div>

          {/* Card 2: Three-State Triple Grid */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white shadow-subtle">
            <div className="h-3.5 w-44 bg-slate-200 rounded pb-1" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {['Thanh toán', 'Mua nguồn', 'Giao hàng'].map((label, i) => (
                <div
                  key={i}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-2"
                >
                  <div className="h-2.5 w-16 bg-slate-200 rounded" />
                  <div className="h-5 w-20 bg-slate-200 rounded-full" />
                  <div className="h-2.5 w-24 bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          </div>

          {/* Card 3: Refund Request Card */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white shadow-subtle">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded bg-slate-200" />
                <div className="h-3.5 w-36 bg-slate-200 rounded" />
              </div>
              <div className="h-5 w-24 bg-slate-100 rounded-full" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 rounded" />
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
              <div className="h-2.5 w-16 bg-slate-200 rounded" />
              <div className="h-3 w-full bg-slate-100 rounded" />
            </div>
          </div>

          {/* Section 4: Audit Timeline */}
          <DrawerTimelineSkeleton steps={3} />
        </>
      )}

      {/* 3. CUSTOMER DETAIL SKELETON */}
      {type === 'customer' && (
        <>
          {/* Card 1: Identity & Security Card */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white shadow-subtle">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <div className="w-4 h-4 rounded bg-slate-200" />
              <div className="h-3.5 w-48 bg-slate-200 rounded" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs pt-1">
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-18 bg-slate-200 rounded" />
                <div className="h-3.5 w-24 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 rounded" />
              </div>
            </div>
          </div>

          {/* Card 2: 3-Column Financial & Order Metrics */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white shadow-subtle">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <div className="w-4 h-4 rounded bg-slate-200" />
              <div className="h-3.5 w-36 bg-slate-200 rounded" />
            </div>
            <div className="grid grid-cols-3 gap-2.5 pt-1">
              {['Tổng chi tiêu', 'Tổng đơn hàng', 'Đơn thành công'].map((_, i) => (
                <div
                  key={i}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-2"
                >
                  <div className="h-2.5 w-18 bg-slate-200 rounded" />
                  <div className="h-5 w-16 bg-slate-200 rounded" />
                  <div className="h-2 w-12 bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          </div>

          {/* Card 3: Recent Orders List */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white shadow-subtle">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded bg-slate-200" />
                <div className="h-3.5 w-40 bg-slate-200 rounded" />
              </div>
              <div className="h-3 w-16 bg-slate-100 rounded" />
            </div>
            <div className="space-y-2 pt-1">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100"
                >
                  <div className="space-y-1">
                    <div className="h-3.5 w-28 bg-slate-200 rounded" />
                    <div className="h-2.5 w-20 bg-slate-100 rounded" />
                  </div>
                  <div className="space-y-1 text-right">
                    <div className="h-3.5 w-20 bg-slate-200 rounded ml-auto" />
                    <div className="h-4 w-16 bg-slate-100 rounded-full ml-auto" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* 4. FULFILLMENT DETAIL SKELETON */}
      {type === 'fulfillment' && (
        <>
          {/* Box 1: Decision Guidance / Warning Placeholder */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 rounded bg-slate-200 shrink-0" />
              <div className="h-3.5 w-52 bg-slate-200 rounded" />
            </div>
            <div className="h-3 w-4/5 bg-slate-100 rounded" />
          </div>

          {/* Card 2: Primary Order & Fulfillment Card */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3.5 bg-white shadow-subtle">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded bg-slate-200" />
                <div className="h-3.5 w-40 bg-slate-200 rounded" />
              </div>
              <div className="h-6 w-24 bg-slate-100 rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="h-2.5 w-16 bg-slate-200 rounded" />
                <div className="h-3.5 w-36 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 rounded" />
                <div className="h-3.5 w-24 bg-slate-100 rounded" />
              </div>
            </div>
          </div>

          {/* Card 3: Delivery Package & Source Status */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white shadow-subtle">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <div className="w-4 h-4 rounded bg-slate-200" />
              <div className="h-3.5 w-36 bg-slate-200 rounded" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 rounded" />
                <div className="h-5 w-20 bg-slate-100 rounded-full" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 rounded" />
                <div className="h-5 w-24 bg-slate-100 rounded-full" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 rounded" />
              </div>
            </div>
          </div>

          {/* Section 4: Operational Timeline */}
          <DrawerTimelineSkeleton steps={4} />
        </>
      )}

      {/* 5. PAYMENT DETAIL SKELETON */}
      {type === 'payment' && (
        <>
          {/* Card 1: Transaction Overview Card */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3.5 bg-white shadow-subtle">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded bg-slate-200" />
                <div className="h-3.5 w-44 bg-slate-200 rounded" />
              </div>
              <div className="h-6 w-24 bg-slate-100 rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="h-2.5 w-16 bg-slate-200 rounded" />
                <div className="h-3.5 w-36 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-24 bg-slate-200 rounded" />
                <div className="h-3.5 w-28 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-20 bg-slate-200 rounded" />
                <div className="h-3.5 w-32 bg-slate-100 rounded" />
              </div>
              <div className="space-y-1.5">
                <div className="h-2.5 w-28 bg-slate-200 rounded" />
                <div className="h-3.5 w-24 bg-slate-100 rounded" />
              </div>
            </div>
          </div>

          {/* Card 2: Security & Verification Card */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white shadow-subtle">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <div className="w-4 h-4 rounded bg-slate-200" />
              <div className="h-3.5 w-48 bg-slate-200 rounded" />
            </div>
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <div className="h-3.5 w-36 bg-slate-200 rounded" />
                <div className="h-5 w-20 bg-slate-100 rounded-full" />
              </div>
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <div className="h-3.5 w-32 bg-slate-200 rounded" />
                <div className="h-5 w-24 bg-slate-100 rounded-full" />
              </div>
            </div>
          </div>

          {/* Section 3: Payment Timeline */}
          <DrawerTimelineSkeleton steps={4} />
        </>
      )}

      {/* 6. FORM SKELETON (ProductPriceDrawer) */}
      {type === 'form' && (
        <>
          {/* Card 1: Supplier Cost Reference Box */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="h-3 w-36 bg-slate-200 rounded" />
              <div className="h-3.5 w-24 bg-slate-200 rounded" />
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-100">
              <div className="h-3 w-32 bg-slate-200 rounded" />
              <div className="h-3.5 w-20 bg-slate-100 rounded" />
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-100">
              <div className="h-3 w-28 bg-slate-200 rounded" />
              <div className="h-5 w-20 bg-slate-100 rounded-full" />
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-100">
              <div className="h-2.5 w-24 bg-slate-200 rounded" />
              <div className="h-2.5 w-28 bg-slate-100 rounded" />
            </div>
          </div>

          {/* Card 2: Price Input & Margin Projection */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white shadow-subtle">
            <div className="space-y-1.5">
              <div className="h-3.5 w-28 bg-slate-200 rounded" />
              <div className="h-11 w-full bg-slate-100 rounded-xl" />
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                <div className="h-2.5 w-16 bg-slate-200 rounded" />
                <div className="h-4 w-20 bg-slate-200 rounded" />
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                <div className="h-2.5 w-16 bg-slate-200 rounded" />
                <div className="h-4 w-20 bg-slate-200 rounded" />
              </div>
            </div>
          </div>

          {/* Card 3: Custom Title & Description Inputs */}
          <div className="rounded-2xl border border-slate-200 p-4 space-y-3 bg-white shadow-subtle">
            <div className="space-y-1.5">
              <div className="h-3.5 w-24 bg-slate-200 rounded" />
              <div className="h-10 w-full bg-slate-100 rounded-xl" />
            </div>
            <div className="space-y-1.5">
              <div className="h-3.5 w-28 bg-slate-200 rounded" />
              <div className="h-20 w-full bg-slate-100 rounded-xl" />
            </div>
          </div>

          {/* Card 4: Publication Status Toggle Box */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
            <div className="space-y-1">
              <div className="h-3.5 w-28 bg-slate-200 rounded" />
              <div className="h-2.5 w-40 bg-slate-100 rounded" />
            </div>
            <div className="w-12 h-6 bg-slate-200 rounded-full" />
          </div>
        </>
      )}
    </div>
  );
}
