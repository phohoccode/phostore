'use client';

import React, { useState } from 'react';
import { AdminSidebar } from './AdminSidebar';
import { AdminHeader } from './AdminHeader';
import { RequireAdminAuth, useAdminAuth } from '@/lib/auth-context';
import { useAdminBadges } from '@/lib/admin-badges-context';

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
  attentionCount,
  paymentReviewCount,
  fulfillmentAttentionCount,
  isLowBalance,
  isLoading = false,
}: AdminShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { status } = useAdminAuth();
  const badges = useAdminBadges();
  const effectiveLoading = isLoading || status === 'loading';

  const resolvedAttentionCount = attentionCount ?? badges.attentionCount;
  const resolvedPaymentReviewCount = paymentReviewCount ?? badges.paymentReviewCount;
  const resolvedFulfillmentAttentionCount =
    fulfillmentAttentionCount ?? badges.fulfillmentAttentionCount;
  const resolvedIsLowBalance = isLowBalance ?? badges.isLowBalance;

  return (
    <RequireAdminAuth>
      <div className="relative z-10 min-h-screen bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans">
        <div className="flex-1 flex">
          {/* Sidebar */}
          <AdminSidebar
            isOpen={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
            attentionCount={resolvedAttentionCount}
            paymentReviewCount={resolvedPaymentReviewCount}
            fulfillmentAttentionCount={resolvedFulfillmentAttentionCount}
            isLowBalance={resolvedIsLowBalance}
          />

          {/* Main Content Area */}
          <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
            <AdminHeader
              title={title}
              subtitle={subtitle}
              onOpenSidebar={() => setSidebarOpen(true)}
              attentionCount={resolvedAttentionCount}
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
