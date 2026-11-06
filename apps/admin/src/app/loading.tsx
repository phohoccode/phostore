'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { AdminShell } from '@/components/AdminShell';
import { DashboardLoadingSkeleton } from '@/components/LoadingSkeleton';

export default function DashboardLoading() {
  const pathname = usePathname();
  const isCustomer = Boolean(
    pathname?.startsWith('/customer/') ||
    (typeof window !== 'undefined' && window.location.pathname.startsWith('/customer/'))
  );

  // When on customer routes or before client pathname is established during SSR,
  // do not invoke AdminShell to avoid unauthenticated AdminAuthProvider errors.
  if (isCustomer || !pathname) {
    return (
      <main role="status" className="min-h-screen flex items-center justify-center text-slate-500 text-sm">
        Đang tải...
      </main>
    );
  }

  return (
    <AdminShell
      title="Tổng quan"
      subtitle="Số liệu kinh doanh và trạng thái vận hành hệ thống"
      isLoading={true}
    >
      <div className="space-y-6">
        {/* Header Actions Skeleton */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="h-8 w-24 bg-slate-100 rounded-xl animate-pulse" />
        </div>

        <DashboardLoadingSkeleton />
      </div>
    </AdminShell>
  );
}
