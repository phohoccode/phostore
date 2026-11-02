'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  ShoppingCart,
  Filter,
  Sparkles,
  Info,
  ShieldAlert,
  Download,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { OrdersTable } from '@/components/OrdersTable';
import { OrderDetailDrawer } from '@/components/OrderDetailDrawer';
import { LoadingSkeletonTable } from '@/components/LoadingSkeleton';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { INITIAL_ORDERS } from '@/lib/mock-dashboard';
import { AdminOrder } from '@/types/dashboard-view';

type ViewMode = 'NORMAL' | 'LOADING' | 'EMPTY' | 'ERROR';

function OrdersContent() {
  const searchParams = useSearchParams();
  const focusParam = searchParams.get('focus');
  const filterParam = searchParams.get('filter');

  const [viewMode, setViewMode] = useState<ViewMode>('NORMAL');
  const [orders, setOrders] = useState<AdminOrder[]>(INITIAL_ORDERS);
  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Auto focus if opened from link
  useEffect(() => {
    if (focusParam) {
      const found = orders.find((o) => o.id === focusParam);
      if (found) {
        setSelectedOrder(found);
        setDrawerOpen(true);
      }
    }
  }, [focusParam, orders]);

  const handleSelectOrder = (order: AdminOrder) => {
    setSelectedOrder(order);
    setDrawerOpen(true);
  };

  const handleStatusChangeDemo = (orderId: string, newStatus: AdminOrder['status']) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
    );
    if (selectedOrder && selectedOrder.id === orderId) {
      setSelectedOrder((prev) => (prev ? { ...prev, status: newStatus } : null));
    }
  };

  return (
    <AdminShell
      title="Quản lý Đơn hàng"
      subtitle="Theo dõi toàn bộ chu trình thanh toán payOS, mua hàng SumiStore và giao tin nhắn bot"
      orders={orders}
    >
      <div className="space-y-6">
        {/* Top Demo State Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Sparkles className="w-4 h-4 text-brand-600" />
            <span className="font-semibold text-slate-800">Bộ giả lập trạng thái UI:</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode('NORMAL')}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                viewMode === 'NORMAL'
                  ? 'bg-brand-500 text-white font-semibold'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Dữ liệu mẫu ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('LOADING')}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                viewMode === 'LOADING'
                  ? 'bg-brand-500 text-white font-semibold'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Chế độ Tải
            </button>
            <button
              type="button"
              onClick={() => setViewMode('EMPTY')}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                viewMode === 'EMPTY'
                  ? 'bg-brand-500 text-white font-semibold'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Chế độ Trống
            </button>
            <button
              type="button"
              onClick={() => setViewMode('ERROR')}
              className={`px-3 py-1 rounded-xl text-xs font-medium transition-colors ${
                viewMode === 'ERROR'
                  ? 'bg-rose-600 text-white font-semibold'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              Chế độ Lỗi
            </button>
          </div>
        </div>

        {/* State Machine Overview Banner */}
        <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-800 uppercase tracking-wider">
            <span className="flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-brand-600" />
              Quy tắc máy trạng thái đơn hàng (P00 Invariants)
            </span>
            <span className="text-[11px] font-normal text-slate-400 lowercase">
              11 trạng thái chuẩn
            </span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Chỉ đơn xác nhận thanh toán hợp lệ mới chuyển <code>PAID</code>. Worker xử lý mua hàng với khóa hàng đợi PostgreSQL <code>FOR UPDATE SKIP LOCKED</code>. Đơn gặp lỗi mạng API SumiStore chuyển sang <code>RECONCILING</code> và chặn lệnh POST tự động để tránh trừ tiền kép.
          </p>
        </div>

        {viewMode === 'LOADING' ? (
          <LoadingSkeletonTable rows={8} />
        ) : viewMode === 'ERROR' ? (
          <ErrorState
            title="Lỗi tải danh sách đơn hàng"
            message="Không thể kết nối đến cơ sở dữ liệu Supabase hoặc hàng đợi worker_jobs."
            onRetry={() => setViewMode('NORMAL')}
          />
        ) : viewMode === 'EMPTY' ? (
          <EmptyState
            title="Chưa có đơn hàng nào"
            description="Chưa có khách hàng nào đặt đơn qua bot Telegram hoặc trang web."
            actionText="Nạp danh sách mẫu"
            onAction={() => setViewMode('NORMAL')}
          />
        ) : (
          <OrdersTable
            orders={orders}
            onSelectOrder={handleSelectOrder}
            initialFilter={filterParam === 'ATTENTION' ? 'ATTENTION' : 'ALL'}
          />
        )}
      </div>

      {/* Drawer */}
      <OrderDetailDrawer
        order={selectedOrder}
        isOpen={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setSelectedOrder(null);
        }}
        onStatusChangeDemo={handleStatusChangeDemo}
      />
    </AdminShell>
  );
}

export default function OrdersPage() {
  return (
    <Suspense fallback={<LoadingSkeletonTable rows={8} />}>
      <OrdersContent />
    </Suspense>
  );
}
