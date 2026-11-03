'use client';

import React, { useState } from 'react';
import { AdminSidebar } from './AdminSidebar';
import { AdminHeader } from './AdminHeader';
import { DemoBanner } from './DemoBanner';
import { OrderDetailDrawer } from './OrderDetailDrawer';
import { AdminOrder } from '@/types/dashboard-view';
import { INITIAL_ORDERS } from '@/lib/mock-dashboard';
import { RequireAdminAuth } from '@/lib/auth-context';

interface AdminShellProps {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
  orders?: AdminOrder[];
}

export function AdminShell({
  children,
  title,
  subtitle,
  orders = INITIAL_ORDERS,
}: AdminShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [localOrders, setLocalOrders] = useState<AdminOrder[]>(orders);

  const attentionCount = localOrders.filter(
    (o) =>
      o.status === 'RECONCILING' ||
      o.status === 'PURCHASE_FAILED' ||
      o.status === 'DELIVERY_FAILED' ||
      o.status === 'REFUND_PENDING'
  ).length;

  const handleSelectOrderById = (orderId: string) => {
    const found = localOrders.find((o) => o.id === orderId);
    if (found) {
      setSelectedOrder(found);
      setIsDrawerOpen(true);
    }
  };

  const handleStatusChangeDemo = (orderId: string, newStatus: AdminOrder['status']) => {
    setLocalOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
    );
    if (selectedOrder && selectedOrder.id === orderId) {
      setSelectedOrder((prev) => (prev ? { ...prev, status: newStatus } : null));
    }
  };

  return (
    <RequireAdminAuth>
      <div className="min-h-screen bg-surface-bg flex flex-col font-sans">
        {/* Demo Banner */}
        <DemoBanner />

        <div className="flex-1 flex">
          {/* Sidebar */}
          <AdminSidebar
            isOpen={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
            attentionCount={attentionCount}
            paymentReviewCount={3}
            fulfillmentAttentionCount={3}
            isLowBalance={true}
          />

          {/* Main Content Area */}
          <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
            <AdminHeader
              title={title}
              subtitle={subtitle}
              onOpenSidebar={() => setSidebarOpen(true)}
              onSelectOrder={handleSelectOrderById}
            />

            <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full">
              {children}
            </main>
          </div>
        </div>

        {/* Global Order Detail Drawer */}
        <OrderDetailDrawer
          order={selectedOrder}
          isOpen={isDrawerOpen}
          onClose={() => {
            setIsDrawerOpen(false);
            setSelectedOrder(null);
          }}
          onStatusChangeDemo={handleStatusChangeDemo}
        />
      </div>
    </RequireAdminAuth>
  );
}

