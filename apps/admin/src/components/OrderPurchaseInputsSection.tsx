'use client';

import React, { useState } from 'react';
import type { PurchaseInputs } from '@sumistore/contracts';
import { Check, Copy, KeyRound } from 'lucide-react';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';

interface OrderPurchaseInputsSectionProps {
  purchaseInputs?: PurchaseInputs | null;
}

/** Displays decrypted customer activation inputs for order operators, with one-click copy. */
export function OrderPurchaseInputsSection({
  purchaseInputs,
}: OrderPurchaseInputsSectionProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copy = useAdminClipboard();

  const email = purchaseInputs?.customerEmail?.trim();
  const accounts = purchaseInputs?.customerAccounts?.filter((item) => item.trim().length > 0) ?? [];
  const slotMonths = purchaseInputs?.slotMonths;

  if (!email && accounts.length === 0 && slotMonths === undefined) {
    return null;
  }

  const handleCopy = async (key: string, value: string) => {
    try {
      if (await copy(value)) {
        setCopiedKey(key);
        setTimeout(() => {
          setCopiedKey((current) => (current === key ? null : current));
        }, 1800);
      }
    } catch {
      // Clipboard failures are non-fatal here.
    }
  };

  return (
    <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
          <KeyRound className="w-4 h-4 text-brand-600 dark:text-brand-400" />
          Thông tin kích hoạt từ khách
        </h4>
        {accounts.length > 1 && (
          <button
            type="button"
            onClick={() => void handleCopy('accounts:all', accounts.join('\n'))}
            className="inline-flex h-7 items-center gap-1 rounded-none border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
          >
            {copiedKey === 'accounts:all' ? (
              <>
                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                <span>Đã sao chép tất cả</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Sao chép tất cả</span>
              </>
            )}
          </button>
        )}
      </div>

      <div className="border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 divide-y divide-slate-200/70 dark:divide-slate-800 text-xs">
        {email && (
          <div className="p-3 flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <span className="text-[11px] text-slate-400 dark:text-slate-500 block">
                Email kích hoạt
              </span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 break-all">
                {email}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy('email', email)}
              aria-label="Sao chép email kích hoạt"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-none border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {copiedKey === 'email' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        )}

        {accounts.map((account, index) => (
          <div key={`${index}-${account}`} className="p-3 flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <span className="text-[11px] text-slate-400 dark:text-slate-500 block">
                Tài khoản cần nâng cấp #{index + 1}
              </span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 break-all">
                {account}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(`account:${index}`, account)}
              aria-label={`Sao chép tài khoản ${index + 1}`}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-none border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {copiedKey === `account:${index}` ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        ))}

        {slotMonths !== undefined && (
          <div className="p-3 flex items-center justify-between gap-3">
            <span className="text-[11px] text-slate-400 dark:text-slate-500">Thời hạn gói</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {slotMonths} tháng
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
