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
 * 2. ORDERS PAGE SKELETON
 * Matches Orders table with Order code, Customer, Product, Amount, Statuses, and Action
 */
export function OrdersLoadingSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle overflow-hidden animate-pulse">
      {/* Table Header */}
      <div className="bg-slate-50/80 px-4 py-3 border-b border-slate-200 grid grid-cols-12 gap-2 text-xs">
        <div className="col-span-3 h-3.5 bg-slate-200 rounded w-24" />
        <div className="col-span-2 h-3.5 bg-slate-200 rounded w-20 hidden sm:block" />
        <div className="col-span-3 h-3.5 bg-slate-200 rounded w-24 hidden md:block" />
        <div className="col-span-2 h-3.5 bg-slate-200 rounded w-16" />
        <div className="col-span-1 h-3.5 bg-slate-200 rounded w-16 hidden lg:block" />
        <div className="col-span-1 h-3.5 bg-slate-200 rounded w-12 text-right" />
      </div>
      {/* Table Rows */}
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="px-4 py-3.5 grid grid-cols-12 gap-2 items-center">
            <div className="col-span-3 space-y-1">
              <div className="h-4 w-24 bg-slate-200 rounded" />
              <div className="h-3 w-16 bg-slate-100 rounded" />
            </div>
            <div className="col-span-2 hidden sm:block space-y-1">
              <div className="h-3.5 w-24 bg-slate-200 rounded" />
              <div className="h-2.5 w-16 bg-slate-100 rounded" />
            </div>
            <div className="col-span-3 hidden md:block space-y-1">
              <div className="h-3.5 w-36 bg-slate-200 rounded" />
              <div className="h-2.5 w-20 bg-slate-100 rounded" />
            </div>
            <div className="col-span-2">
              <div className="h-4 w-20 bg-slate-200 rounded" />
            </div>
            <div className="col-span-1 hidden lg:block">
              <div className="h-6 w-20 bg-slate-100 rounded-full" />
            </div>
            <div className="col-span-1 flex justify-end">
              <div className="h-7 w-12 bg-slate-100 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * 3. PRODUCTS PAGE SKELETON
 * Matches Products KPI cards + Search/Filter Bar + Products table with margin & retail price
 */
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
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle overflow-hidden">
        <div className="bg-slate-50/80 px-4 py-3 border-b border-slate-200 grid grid-cols-12 gap-2 text-xs">
          <div className="col-span-4 h-3.5 bg-slate-200 rounded w-32" />
          <div className="col-span-2 h-3.5 bg-slate-200 rounded w-20 hidden sm:block" />
          <div className="col-span-2 h-3.5 bg-slate-200 rounded w-20" />
          <div className="col-span-2 h-3.5 bg-slate-200 rounded w-20 hidden md:block" />
          <div className="col-span-2 h-3.5 bg-slate-200 rounded w-16 text-right" />
        </div>
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="px-4 py-3.5 grid grid-cols-12 gap-2 items-center">
              <div className="col-span-4 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-slate-100 shrink-0" />
                <div className="space-y-1">
                  <div className="h-4 w-40 bg-slate-200 rounded" />
                  <div className="h-3 w-24 bg-slate-100 rounded" />
                </div>
              </div>
              <div className="col-span-2 hidden sm:block">
                <div className="h-4 w-20 bg-slate-200 rounded" />
              </div>
              <div className="col-span-2 space-y-1">
                <div className="h-4 w-24 bg-slate-200 rounded" />
                <div className="h-2.5 w-16 bg-slate-100 rounded" />
              </div>
              <div className="col-span-2 hidden md:block">
                <div className="h-6 w-20 bg-slate-100 rounded-full" />
              </div>
              <div className="col-span-2 flex justify-end gap-2">
                <div className="h-7 w-12 bg-slate-100 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * 4. PAYMENTS PAGE SKELETON
 * Matches Payments KPI cards + Filter Tabs + Payments table
 */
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
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle overflow-hidden">
        <div className="bg-slate-50/80 px-4 py-3 border-b border-slate-200 grid grid-cols-12 gap-2 text-xs">
          <div className="col-span-3 h-3.5 bg-slate-200 rounded w-28" />
          <div className="col-span-3 h-3.5 bg-slate-200 rounded w-28 hidden sm:block" />
          <div className="col-span-2 h-3.5 bg-slate-200 rounded w-20" />
          <div className="col-span-2 h-3.5 bg-slate-200 rounded w-24 hidden md:block" />
          <div className="col-span-2 h-3.5 bg-slate-200 rounded w-16 text-right" />
        </div>
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="px-4 py-3.5 grid grid-cols-12 gap-2 items-center">
              <div className="col-span-3 space-y-1">
                <div className="h-4 w-28 bg-slate-200 rounded" />
                <div className="h-3 w-16 bg-slate-100 rounded" />
              </div>
              <div className="col-span-3 hidden sm:block space-y-1">
                <div className="h-3.5 w-32 bg-slate-200 rounded" />
                <div className="h-2.5 w-20 bg-slate-100 rounded" />
              </div>
              <div className="col-span-2">
                <div className="h-4 w-20 bg-slate-200 rounded" />
              </div>
              <div className="col-span-2 hidden md:block">
                <div className="h-6 w-24 bg-slate-100 rounded-full" />
              </div>
              <div className="col-span-2 flex justify-end">
                <div className="h-7 w-12 bg-slate-100 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * 5. FULFILLMENT PAGE SKELETON
 * Matches Fulfillment KPI cards + Filter Bar + Fulfillment Table
 */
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
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle overflow-hidden">
        <div className="bg-slate-50/80 px-4 py-3 border-b border-slate-200 grid grid-cols-12 gap-2 text-xs">
          <div className="col-span-3 h-3.5 bg-slate-200 rounded w-28" />
          <div className="col-span-3 h-3.5 bg-slate-200 rounded w-32 hidden sm:block" />
          <div className="col-span-2 h-3.5 bg-slate-200 rounded w-20" />
          <div className="col-span-2 h-3.5 bg-slate-200 rounded w-20 hidden md:block" />
          <div className="col-span-2 h-3.5 bg-slate-200 rounded w-16 text-right" />
        </div>
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="px-4 py-3.5 grid grid-cols-12 gap-2 items-center">
              <div className="col-span-3 space-y-1">
                <div className="h-4 w-28 bg-slate-200 rounded" />
                <div className="h-3 w-16 bg-slate-100 rounded" />
              </div>
              <div className="col-span-3 hidden sm:block space-y-1">
                <div className="h-3.5 w-36 bg-slate-200 rounded" />
                <div className="h-2.5 w-16 bg-slate-100 rounded" />
              </div>
              <div className="col-span-2">
                <div className="h-6 w-24 bg-slate-100 rounded-full" />
              </div>
              <div className="col-span-2 hidden md:block">
                <div className="h-6 w-24 bg-slate-100 rounded-full" />
              </div>
              <div className="col-span-2 flex justify-end">
                <div className="h-7 w-12 bg-slate-100 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * 6. CUSTOMERS PAGE SKELETON
 * Matches Customers Table layout (Avatar, Telegram handle/ID, orders, spent, last active)
 */
export function CustomersLoadingSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle overflow-hidden animate-pulse">
      <div className="bg-slate-50/80 px-4 py-3 border-b border-slate-200 grid grid-cols-12 gap-2 text-xs">
        <div className="col-span-4 h-3.5 bg-slate-200 rounded w-32" />
        <div className="col-span-3 h-3.5 bg-slate-200 rounded w-24 hidden sm:block" />
        <div className="col-span-2 h-3.5 bg-slate-200 rounded w-20" />
        <div className="col-span-2 h-3.5 bg-slate-200 rounded w-24 hidden md:block" />
        <div className="col-span-1 h-3.5 bg-slate-200 rounded w-12 text-right" />
      </div>
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="px-4 py-3.5 grid grid-cols-12 gap-2 items-center">
            <div className="col-span-4 flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-slate-100 shrink-0" />
              <div className="space-y-1">
                <div className="h-4 w-32 bg-slate-200 rounded" />
                <div className="h-2.5 w-20 bg-slate-100 rounded" />
              </div>
            </div>
            <div className="col-span-3 hidden sm:block">
              <div className="h-3.5 w-28 bg-slate-100 rounded font-mono" />
            </div>
            <div className="col-span-2 space-y-1">
              <div className="h-4 w-16 bg-slate-200 rounded" />
              <div className="h-2.5 w-12 bg-slate-100 rounded" />
            </div>
            <div className="col-span-2 hidden md:block">
              <div className="h-3.5 w-24 bg-slate-100 rounded" />
            </div>
            <div className="col-span-1 flex justify-end">
              <div className="h-7 w-12 bg-slate-100 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * 7. WALLET PAGE SKELETON
 * Matches WalletBalanceCard (large dual-panel balance display, freshness badge, thresholds, and info disclaimer)
 */
export function WalletLoadingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      {/* Wallet Balance Card Skeleton */}
      <div className="rounded-2xl border border-slate-200/90 p-5 sm:p-6 bg-white shadow-subtle space-y-5">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-slate-100" />
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <div className="h-4 w-44 bg-slate-200 rounded" />
                <div className="h-5 w-24 bg-slate-100 rounded-full" />
              </div>
              <div className="h-3 w-56 bg-slate-100 rounded" />
            </div>
          </div>
          <div className="h-8 w-36 bg-slate-100 rounded-xl" />
        </div>

        {/* Main Balance Display Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
          <div className="sm:col-span-2 p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-3">
            <div className="h-3 w-36 bg-slate-200 rounded" />
            <div className="h-8 w-48 bg-slate-200 rounded-lg" />
            <div className="h-3 w-40 bg-slate-100 rounded" />
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-3">
            <div className="h-3 w-28 bg-slate-200 rounded" />
            <div className="h-5 w-36 bg-slate-200 rounded" />
            <div className="h-3 w-32 bg-slate-100 rounded" />
          </div>
        </div>

        {/* Info Disclaimer Banner */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 flex items-start gap-2.5">
          <div className="w-4 h-4 rounded-full bg-slate-200 shrink-0 mt-0.5" />
          <div className="h-3.5 w-3/4 bg-slate-200 rounded" />
        </div>
      </div>

      {/* Transaction Notice Skeleton Card */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-5 space-y-3">
        <div className="h-4 w-40 bg-slate-200 rounded" />
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-2">
          <div className="h-3.5 w-56 bg-slate-200 rounded" />
          <div className="h-3 w-full bg-slate-100 rounded" />
          <div className="h-3 w-2/3 bg-slate-100 rounded" />
          <div className="pt-2">
            <div className="h-7 w-48 bg-slate-200 rounded-lg" />
          </div>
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
                <div className="h-3.5 w-32 bg-slate-100 rounded font-mono" />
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
