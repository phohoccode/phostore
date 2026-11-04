'use client';

import React, { useState } from 'react';
import { AdminSidebar } from './AdminSidebar';
import { AdminHeader } from './AdminHeader';
import { RequireAdminAuth, useAdminAuth } from '@/lib/auth-context';

interface AdminShellProps {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
  attentionCount?: number;
  paymentReviewCount?: number;
  fulfillmentAttentionCount?: number;
  isLowBalance?: boolean;
  isLoading?: boolean;
}

export function AdminShell({
  children,
  title,
  subtitle,
  attentionCount = 0,
  paymentReviewCount = 0,
  fulfillmentAttentionCount = 0,
  isLowBalance = false,
  isLoading = false,
}: AdminShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { status } = useAdminAuth();
  const effectiveLoading = isLoading || status === 'loading';

  return (
    <RequireAdminAuth>
      <div className="min-h-screen bg-surface-bg flex flex-col font-sans relative">
        <div className="flex-1 flex">
          {/* Sidebar */}
          <AdminSidebar
            isOpen={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
            attentionCount={attentionCount}
            paymentReviewCount={paymentReviewCount}
            fulfillmentAttentionCount={fulfillmentAttentionCount}
            isLowBalance={isLowBalance}
          />

          {/* Main Content Area */}
          <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
            <AdminHeader
              title={title}
              subtitle={subtitle}
              onOpenSidebar={() => setSidebarOpen(true)}
              attentionCount={attentionCount}
              isLoading={effectiveLoading}
            />

            <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto animate-fade-in">
              {children}
            </main>
          </div>
        </div>
      </div>
    </RequireAdminAuth>
  );
}
