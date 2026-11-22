'use client';

import React from 'react';
import { PlusCircle, History, ShieldCheck, RotateCcw } from 'lucide-react';
import type { CustomerWalletTabKey } from './customer-wallet-admin.types';

interface CustomerWalletAdminTabsProps {
  activeTab: CustomerWalletTabKey;
  onTabChange: (tab: CustomerWalletTabKey) => void;
  isOwner?: boolean;
  topupCount?: number;
  ledgerCount?: number;
  reconciliationIssues?: number;
}

export function CustomerWalletAdminTabs({
  activeTab,
  onTabChange,
  isOwner = false,
  topupCount,
  ledgerCount,
  reconciliationIssues,
}: CustomerWalletAdminTabsProps) {
  const tabs = [
    {
      key: 'topups' as CustomerWalletTabKey,
      label: 'Yêu cầu nạp tiền',
      icon: PlusCircle,
      badge: typeof topupCount === 'number' && topupCount > 0 ? topupCount : undefined,
      badgeTone: 'neutral',
    },
    {
      key: 'ledger' as CustomerWalletTabKey,
      label: 'Lịch sử giao dịch',
      icon: History,
      badge: typeof ledgerCount === 'number' && ledgerCount > 0 ? ledgerCount : undefined,
      badgeTone: 'neutral',
    },
    {
      key: 'reconciliation' as CustomerWalletTabKey,
      label: 'Đối soát ví',
      icon: ShieldCheck,
      badge:
        typeof reconciliationIssues === 'number' && reconciliationIssues > 0
          ? reconciliationIssues
          : undefined,
      badgeTone: 'danger',
    },
    ...(isOwner
      ? [
          {
            key: 'refund' as CustomerWalletTabKey,
            label: 'Hoàn tiền ví',
            icon: RotateCcw,
            badge: undefined,
            badgeTone: 'neutral',
          },
        ]
      : []),
  ];

  return (
    <div className="border-b border-slate-200 dark:border-slate-800">
      <nav
        className="flex items-center space-x-1 sm:space-x-2 overflow-x-auto scrollbar-none pb-px"
        aria-label="Quản lý ví khách hàng tabs"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          const Icon = tab.icon;

          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onTabChange(tab.key)}
              className={`min-h-[44px] whitespace-nowrap px-3.5 py-2.5 sm:px-4 sm:py-3 text-xs sm:text-sm font-semibold transition flex items-center gap-2 rounded-t-xl border-b-2 ${
                isActive
                  ? 'border-brand-500 text-brand-700 dark:text-brand-300 bg-brand-50/50 dark:bg-brand-950/20'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50/60 dark:hover:bg-slate-900/40'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  isActive
                    ? 'text-brand-600 dark:text-brand-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              />
              <span>{tab.label}</span>
              {typeof tab.badge !== 'undefined' && (
                <span
                  className={`inline-flex items-center justify-center rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                    tab.badgeTone === 'danger'
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                      : isActive
                        ? 'bg-brand-100 text-brand-800 dark:bg-brand-900/60 dark:text-brand-200'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
