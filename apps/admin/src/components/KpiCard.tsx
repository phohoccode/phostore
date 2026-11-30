'use client';

import React from 'react';
import { LucideIcon } from 'lucide-react';
import { StatusBadge } from './Badge';
import { CssCountUp } from './CssCountUp';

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
      card: 'bg-white/70 dark:bg-slate-900/70 border-slate-200/70 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700',
      iconBox: 'bg-slate-100/70 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300',
      valueColor: 'text-slate-900 dark:text-slate-100',
    },
    success: {
      card: 'bg-white/70 dark:bg-slate-900/70 border-brand-200/70 dark:border-brand-900/40 hover:border-brand-400 dark:hover:border-brand-700',
      iconBox: 'bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400',
      valueColor: 'text-brand-900 dark:text-brand-200',
    },
    warning: {
      card: 'bg-white/70 dark:bg-slate-900/70 border-amber-200/70 dark:border-amber-900/40 hover:border-amber-300',
      iconBox: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400',
      valueColor: 'text-amber-950 dark:text-amber-200',
    },
    info: {
      card: 'bg-white/70 dark:bg-slate-900/70 border-sky-200/70 dark:border-sky-900/40 hover:border-sky-300',
      iconBox: 'bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400',
      valueColor: 'text-slate-900 dark:text-slate-100',
    },
    danger: {
      card: 'bg-white/70 dark:bg-slate-900/70 border-rose-200/70 dark:border-rose-900/40 hover:border-rose-300',
      iconBox: 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400',
      valueColor: 'text-rose-900 dark:text-rose-300',
    },
  }[variant];

  return (
    <div
      className={`rounded-none p-4 sm:p-5 border transition-all duration-200 shadow-none ${variantStyles.card}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
            {title}
          </p>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className={`text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums ${variantStyles.valueColor}`}>
              <CssCountUp value={value} />
            </span>
            {badge && (
              <StatusBadge tone="warning" className="shrink-0">{badge}</StatusBadge>
            )}
          </div>
        </div>
        <div className={`p-2.5 rounded-none shrink-0 ${variantStyles.iconBox}`}>
          <Icon className="w-5 h-5" aria-hidden="true" />
        </div>
      </div>

      {(displaySubValue || note) && (
        <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 gap-2">
          {displaySubValue && <span className="font-medium text-slate-600 dark:text-slate-300 truncate">{displaySubValue}</span>}
          {note && <span className="text-slate-400 dark:text-slate-500 text-[11px] truncate shrink-0">{note}</span>}
        </div>
      )}
    </div>
  );
}

