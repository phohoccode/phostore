import React from 'react';
import { AdminShell } from '@/components/AdminShell';
import { DashboardLoadingSkeleton } from '@/components/LoadingSkeleton';

export default function DashboardLoading() {
  return (
    <AdminShell
      title="Tổng quan"
      subtitle="Số liệu kinh doanh và trạng thái vận hành hệ thống"
      isLoading={true}
    >
      <div className="space-y-6">
        {/* Header Actions Skeleton */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Bảng điều khiển Vận hành
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Dữ liệu thời gian thực từ hệ thống quản trị
            </p>
          </div>

          <div className="h-8 w-24 bg-slate-100 rounded-xl animate-pulse" />
        </div>

        <DashboardLoadingSkeleton />
      </div>
    </AdminShell>
  );
}
