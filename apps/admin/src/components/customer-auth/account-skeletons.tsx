'use client';

import React from 'react';

/**
 * Skeleton cho trang Dashboard Tổng quan (/account)
 */
export function AccountOverviewSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      {/* 1. Profile Card Skeleton */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 shrink-0 rounded-2xl bg-slate-200" />
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <div className="h-5 w-36 rounded-md bg-slate-200" />
                <div className="h-5 w-24 rounded-full bg-slate-200" />
              </div>
              <div className="h-3.5 w-56 rounded bg-slate-200" />
            </div>
          </div>
          <div className="h-8 w-36 rounded-xl bg-slate-200" />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-100 space-y-2">
            <div className="h-3 w-20 rounded bg-slate-200" />
            <div className="h-4 w-36 rounded bg-slate-200" />
          </div>
          <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-100 space-y-2">
            <div className="h-3 w-24 rounded bg-slate-200" />
            <div className="h-4 w-44 rounded bg-slate-200" />
          </div>
          <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-100 sm:col-span-2 lg:col-span-1 space-y-2">
            <div className="h-3 w-32 rounded bg-slate-200" />
            <div className="flex gap-2">
              <div className="h-5 w-16 rounded bg-slate-200" />
              <div className="h-5 w-16 rounded bg-slate-200" />
            </div>
          </div>
        </div>
      </div>

      {/* 2. KPI Metrics Grid Skeleton */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <div className="h-4 w-36 rounded bg-slate-200" />
          <div className="h-4 w-40 rounded bg-slate-200" />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-subtle space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="h-3.5 w-20 rounded bg-slate-200" />
                <div className="h-4 w-4 rounded bg-slate-200" />
              </div>
              <div className="h-7 w-12 rounded-md bg-slate-200" />
              <div className="h-2.5 w-24 rounded bg-slate-200" />
            </div>
          ))}
        </div>
      </div>

      {/* 3. Recent Orders Card Skeleton */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="space-y-1.5">
            <div className="h-5 w-36 rounded bg-slate-200" />
            <div className="h-3 w-64 rounded bg-slate-200" />
          </div>
          <div className="h-4 w-16 rounded bg-slate-200" />
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
            >
              <div className="flex items-start sm:items-center gap-3">
                <div className="h-10 w-10 shrink-0 rounded-xl bg-slate-200" />
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="h-4 w-44 rounded bg-slate-200" />
                    <div className="h-4 w-20 rounded-full bg-slate-200" />
                  </div>
                  <div className="h-3 w-64 rounded bg-slate-200" />
                </div>
              </div>
              <div className="flex items-center gap-3 self-end sm:self-center">
                <div className="h-4 w-20 rounded bg-slate-200" />
                <div className="h-7 w-16 rounded-lg bg-slate-200" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 4. Quick Nav Cards Skeleton */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-subtle space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="h-10 w-10 rounded-xl bg-slate-200" />
              <div className="h-4 w-4 rounded bg-slate-200" />
            </div>
            <div className="h-4 w-28 rounded bg-slate-200" />
            <div className="space-y-1">
              <div className="h-3 w-full rounded bg-slate-200" />
              <div className="h-3 w-4/5 rounded bg-slate-200" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Skeleton cho trang Lịch sử đơn hàng (/account/orders)
 */
export function OrdersListSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      {/* Filters Bar Skeleton */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-subtle sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
            <div className="h-7 w-24 rounded-lg bg-slate-200" />
            <div className="h-7 w-28 rounded-lg bg-slate-200" />
            <div className="h-7 w-24 rounded-lg bg-slate-200" />
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="h-8 w-40 rounded-xl bg-slate-200" />
            <div className="h-8 w-52 rounded-xl bg-slate-200" />
          </div>
        </div>
      </div>

      {/* Orders List Container Skeleton */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="h-4 w-48 rounded bg-slate-200" />
          <div className="h-4 w-16 rounded bg-slate-200" />
        </div>

        <div className="divide-y divide-slate-100">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3.5">
                <div className="h-11 w-11 shrink-0 rounded-xl bg-slate-200" />
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="h-4.5 w-52 rounded bg-slate-200" />
                    <div className="h-5 w-24 rounded-full bg-slate-200" />
                  </div>
                  <div className="h-3.5 w-72 rounded bg-slate-200" />
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4 self-end sm:self-center">
                <div className="text-right space-y-1">
                  <div className="h-4 w-24 rounded bg-slate-200" />
                  <div className="h-2.5 w-16 rounded bg-slate-200" />
                </div>
                <div className="h-8 w-20 rounded-xl bg-slate-200" />
              </div>
            </div>
          ))}
        </div>

        {/* Pagination Skeleton */}
        <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
          <div className="h-4 w-28 rounded bg-slate-200" />
          <div className="flex gap-2">
            <div className="h-7 w-24 rounded-xl bg-slate-200" />
            <div className="h-7 w-24 rounded-xl bg-slate-200" />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton cho trang Chi tiết đơn hàng (/account/orders/[id])
 */
export function OrderDetailSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      {/* Back button */}
      <div className="h-4 w-44 rounded bg-slate-200" />

      {/* 1. Primary Header Card Skeleton */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="h-5 w-28 rounded bg-slate-200" />
              <div className="h-5 w-5 rounded bg-slate-200" />
              <div className="h-5 w-24 rounded-full bg-slate-200" />
            </div>
            <div className="h-3 w-48 rounded bg-slate-200" />
          </div>
          <div className="h-7 w-28 rounded-lg bg-slate-200" />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div className="space-y-3">
            <div className="h-3 w-28 rounded bg-slate-200" />
            <div className="flex items-start gap-3">
              <div className="h-12 w-12 shrink-0 rounded-xl bg-slate-200" />
              <div className="space-y-2">
                <div className="h-5 w-48 rounded bg-slate-200" />
                <div className="h-3.5 w-36 rounded bg-slate-200" />
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-4 border border-slate-100 space-y-2">
            <div className="h-3 w-28 rounded bg-slate-200" />
            <div className="h-8 w-32 rounded bg-slate-200" />
            <div className="h-3 w-48 rounded bg-slate-200" />
          </div>
        </div>
      </div>

      {/* 2. Delivery & Entitlement Card Skeleton */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="h-5 w-52 rounded bg-slate-200" />
            <div className="h-3 w-64 rounded bg-slate-200" />
          </div>
          <div className="h-5 w-32 rounded-full bg-slate-200" />
        </div>

        <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="h-11 w-11 shrink-0 rounded-xl bg-slate-200" />
              <div className="space-y-2">
                <div className="h-4 w-60 rounded bg-slate-200" />
                <div className="h-3 w-80 rounded bg-slate-200" />
              </div>
            </div>
            <div className="h-10 w-40 rounded-xl bg-slate-200" />
          </div>
        </div>
      </div>

      {/* 3. Product Guides Skeleton */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card space-y-4">
        <div className="h-4 w-44 rounded bg-slate-200" />
        <div className="h-20 w-full rounded-xl bg-slate-100" />
      </div>

      {/* 4. Support Box Skeleton */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-subtle flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 shrink-0 rounded-xl bg-slate-200" />
          <div className="space-y-1.5">
            <div className="h-4 w-48 rounded bg-slate-200" />
            <div className="h-3 w-64 rounded bg-slate-200" />
          </div>
        </div>
        <div className="h-9 w-44 rounded-xl bg-slate-200" />
      </div>
    </div>
  );
}

/**
 * Skeleton cho trang Sản phẩm đã mua (/account/purchases)
 */
export function PurchasesSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="space-y-1.5">
            <div className="h-4 w-52 rounded bg-slate-200" />
            <div className="h-3 w-80 rounded bg-slate-200" />
          </div>
          <div className="h-4 w-16 rounded bg-slate-200" />
        </div>

        <div className="divide-y divide-slate-100">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="flex flex-col gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3.5">
                <div className="h-11 w-11 shrink-0 rounded-xl bg-slate-200" />
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="h-4.5 w-48 rounded bg-slate-200" />
                    <div className="h-5 w-24 rounded-full bg-slate-200" />
                  </div>
                  <div className="h-3.5 w-64 rounded bg-slate-200" />
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-center">
                <div className="h-8 w-28 rounded-xl bg-slate-200" />
                <div className="h-8 w-20 rounded-xl bg-slate-200" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton cho trang Cài đặt tài khoản (/account/settings)
 */
export function AccountSettingsSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="h-5 w-48 rounded bg-slate-200 border-b border-slate-100 pb-4" />

        <div className="mt-5 space-y-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 p-4 border border-slate-100"
            >
              <div className="space-y-1.5">
                <div className="h-3 w-36 rounded bg-slate-200" />
                <div className="h-4 w-56 rounded bg-slate-200" />
              </div>
              <div className="h-8 w-24 rounded-lg bg-slate-200" />
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {[1, 2].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-subtle space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="h-10 w-10 rounded-xl bg-slate-200" />
              <div className="h-4 w-4 rounded bg-slate-200" />
            </div>
            <div className="h-4 w-36 rounded bg-slate-200" />
            <div className="h-3 w-4/5 rounded bg-slate-200" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Skeleton cho trang Liên kết tài khoản (/account/connections)
 */
export function AccountConnectionsSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="space-y-1.5">
            <div className="h-5 w-56 rounded bg-slate-200" />
            <div className="h-3 w-72 rounded bg-slate-200" />
          </div>
          <div className="h-4 w-16 rounded bg-slate-200" />
        </div>

        <div className="mt-5 divide-y divide-slate-100">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="h-4 w-36 rounded bg-slate-200" />
                  <div className="h-5 w-24 rounded-full bg-slate-200" />
                </div>
                <div className="h-3 w-64 rounded bg-slate-200" />
              </div>
              <div className="h-4 w-28 rounded bg-slate-200 self-end sm:self-center" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
