'use client';

import React from 'react';
import { StatusBadge } from './Badge';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

interface PageHeaderProps {
  title: string;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, subtitle, badge, actions, className = '' }: PageHeaderProps) {
  return (
    <div className={`space-y-1.5 pb-2 sm:pb-3 ${className}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {title}
          </h1>
          {badge &&
            (typeof badge === 'string' ? (
              <StatusBadge tone="brand">{badge}</StatusBadge>
            ) : (
              <span className="inline-flex shrink-0 whitespace-nowrap items-center">{badge}</span>
            ))}
          {subtitle && (
            <div className="w-full text-xs text-slate-500 dark:text-slate-400 font-normal sm:w-auto sm:border-l sm:border-slate-200 dark:sm:border-slate-800 sm:pl-2.5">
              {subtitle}
            </div>
          )}
        </div>

        {actions && (
          <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto flex-wrap">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}
