'use client';

import React from 'react';
import { LucideIcon } from 'lucide-react';

interface KpiCardProps {
  title: string;
  value: string;
  subValue?: string;
  subtext?: string;
  icon: LucideIcon;
  variant?: 'default' | 'success' | 'warning' | 'info';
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
      card: 'bg-white border-surface-border hover:border-slate-300',
      iconBox: 'bg-slate-50 text-slate-600 border border-slate-100',
      valueColor: 'text-slate-900',
    },
    success: {
      card: 'bg-white border-brand-200/90 hover:border-brand-400',
      iconBox: 'bg-brand-50 text-brand-600 border border-brand-100',
      valueColor: 'text-brand-900',
    },
    warning: {
      card: 'bg-white border-amber-200 hover:border-amber-300 ring-1 ring-amber-100',
      iconBox: 'bg-amber-50 text-amber-700 border border-amber-200',
      valueColor: 'text-amber-950',
    },
    info: {
      card: 'bg-white border-sky-100 hover:border-sky-300',
      iconBox: 'bg-sky-50 text-sky-600 border border-sky-100',
      valueColor: 'text-slate-900',
    },
  }[variant];

  return (
    <div
      className={`rounded-2xl p-5 border transition-all duration-200 shadow-subtle ${variantStyles.card}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">
            {title}
          </p>
          <div className="flex items-baseline gap-2">
            <span className={`text-2xl font-bold tracking-tight ${variantStyles.valueColor}`}>
              {value}
            </span>
            {badge && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                {badge}
              </span>
            )}
          </div>
        </div>
        <div className={`p-2.5 rounded-xl shrink-0 ${variantStyles.iconBox}`}>
          <Icon className="w-5 h-5" aria-hidden="true" />
        </div>
      </div>

      {(displaySubValue || note) && (
        <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          {displaySubValue && <span className="font-medium text-slate-600">{displaySubValue}</span>}
          {note && <span className="text-slate-400 text-[11px] truncate">{note}</span>}
        </div>
      )}
    </div>
  );
}

