'use client';

import React from 'react';
import { LucideIcon } from 'lucide-react';

interface KpiCardProps {
  title: string;
  value: string;
  subValue?: string;
  subtext?: string;
  icon: LucideIcon;
  variant?: 'default' | 'success' | 'warning' | 'info'| "danger";
  note?: string;
  badge?: string;
}

export function KpiCard({
  title,
  value,
  subValue,
  subtext,
  icon: Icon,
  variant = 'default',
  note,
  badge,
}: KpiCardProps) {
  const displaySubValue = subValue || subtext;
  const variantStyles = {
    default: {
      card: 'bg-white dark:bg-slate-900 border-surface-border dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700',
      iconBox: 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-100 dark:border-slate-700/60',
      valueColor: 'text-slate-900 dark:text-slate-100',
    },
    success: {
      card: 'bg-white dark:bg-slate-900 border-brand-200/90 dark:border-brand-900/60 hover:border-brand-400 dark:hover:border-brand-700',
      iconBox: 'bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 border border-brand-100 dark:border-brand-800/60',
      valueColor: 'text-brand-900 dark:text-brand-200',
    },
    warning: {
      card: 'bg-white dark:bg-slate-900 border-amber-200 dark:border-amber-900/60 hover:border-amber-300 ring-1 ring-amber-100 dark:ring-amber-950/40',
      iconBox: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800/60',
      valueColor: 'text-amber-950 dark:text-amber-200',
    },
    info: {
      card: 'bg-white dark:bg-slate-900 border-sky-100 dark:border-sky-900/60 hover:border-sky-300',
      iconBox: 'bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 border border-sky-100 dark:border-sky-800/60',
      valueColor: 'text-slate-900 dark:text-slate-100',
    },
    danger: {
      card: 'bg-white dark:bg-slate-900 border-red-200 dark:border-red-900/60 hover:border-red-300 ring-1 ring-red-100 dark:ring-red-950/40',
      iconBox: 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800/60',
      valueColor: 'text-red-900 dark:text-red-300',
    },
  }[variant];

  return (
    <div
      className={`rounded-2xl p-4 sm:p-5 border transition-all duration-200 shadow-subtle ${variantStyles.card}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
            {title}
          </p>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className={`text-xl sm:text-2xl font-bold tracking-tight tabular-nums ${variantStyles.valueColor}`}>
              {value}
            </span>
            {badge && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 whitespace-nowrap shrink-0">
                {badge}
              </span>
            )}
          </div>
        </div>
        <div className={`p-2 rounded-xl shrink-0 ${variantStyles.iconBox}`}>
          <Icon className="w-5 h-5" aria-hidden="true" />
        </div>
      </div>

      {(displaySubValue || note) && (
        <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 gap-2">
          {displaySubValue && <span className="font-medium text-slate-600 dark:text-slate-300 truncate">{displaySubValue}</span>}
          {note && <span className="text-slate-400 dark:text-slate-500 text-[11px] truncate shrink-0">{note}</span>}
        </div>
      )}
    </div>
  );
}

