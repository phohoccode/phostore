'use client';

import React from 'react';

export type BadgeTone =
  | 'success'
  | 'danger'
  | 'warning'
  | 'neutral'
  | 'info'
  | 'brand'
  | 'purple';

export interface BadgeToneStyle {
  container: string;
  dot: string;
}

/**
 * Static semantic badge tokens (Tailwind JIT-safe, high-contrast light surface).
 */
export const BADGE_TONE_STYLES: Record<BadgeTone, BadgeToneStyle> = {
  success: {
    container: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60',
    dot: 'bg-emerald-500',
  },
  danger: {
    container: 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60',
    dot: 'bg-rose-500',
  },
  warning: {
    container: 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60',
    dot: 'bg-amber-500',
  },
  neutral: {
    container: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
    dot: 'bg-slate-400',
  },
  info: {
    container: 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60',
    dot: 'bg-blue-500',
  },
  brand: {
    container: 'bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 border-brand-200 dark:border-brand-800/60',
    dot: 'bg-brand-500',
  },
  purple: {
    container: 'bg-purple-50 dark:bg-purple-950/50 text-purple-800 dark:text-purple-300 border-purple-200 dark:border-purple-800/60',
    dot: 'bg-purple-500',
  },
};

export const BADGE_BASE_CLASS =
  'inline-flex h-6 px-2.5 rounded-full text-[11px] font-semibold leading-none border items-center gap-1.5 whitespace-nowrap shrink-0 align-middle transition-colors';

export function inferBadgeToneFromClasses(classes: string | undefined): BadgeTone {
  if (!classes) return 'neutral';
  if (classes.includes('emerald')) return 'success';
  if (classes.includes('rose')) return 'danger';
  if (classes.includes('amber')) return 'warning';
  if (classes.includes('purple')) return 'purple';
  if (classes.includes('blue') || classes.includes('sky') || classes.includes('indigo')) return 'info';
  if (classes.includes('brand')) return 'brand';
  return 'neutral';
}

export interface StatusBadgeProps {
  children: React.ReactNode;
  tone?: BadgeTone;
  dot?: boolean;
  icon?: React.ReactNode;
  title?: string;
  maxWidthClass?: string;
  className?: string;
}

/**
 * Factual system/entity state badge (pill with optional 6px dot, never pulsing by default).
 */
export function StatusBadge({
  children,
  tone = 'neutral',
  dot = false,
  icon,
  title,
  maxWidthClass = 'max-w-full',
  className = '',
}: StatusBadgeProps) {
  const styles = BADGE_TONE_STYLES[tone];

  return (
    <span
      title={title}
      className={`${BADGE_BASE_CLASS} ${styles.container} ${maxWidthClass} ${className}`}
    >
      {icon ? (
        <span className="inline-flex items-center shrink-0" aria-hidden="true">
          {icon}
        </span>
      ) : dot ? (
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${styles.dot}`}
          aria-hidden="true"
        />
      ) : null}
      <span className="truncate">{children}</span>
    </span>
  );
}

export interface ActionBadgeProps {
  children: React.ReactNode;
  tone?: Extract<BadgeTone, 'warning' | 'danger' | 'info' | 'neutral'>;
  icon?: React.ReactNode;
  title?: string;
  maxWidthClass?: string;
  className?: string;
}

/**
 * Attention / pending user-action badge (pill without status dot).
 */
export function ActionBadge({
  children,
  tone = 'warning',
  icon,
  title,
  maxWidthClass = 'max-w-full',
  className = '',
}: ActionBadgeProps) {
  const styles = BADGE_TONE_STYLES[tone];

  return (
    <span
      title={title}
      className={`${BADGE_BASE_CLASS} ${styles.container} ${maxWidthClass} ${className}`}
    >
      {icon && (
        <span className="inline-flex items-center shrink-0" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="truncate">{children}</span>
    </span>
  );
}

export interface CategoryBadgeProps {
  label: string;
  title?: string;
  maxWidthClass?: string;
  className?: string;
}

/**
 * Neutral taxonomy/category label (`rounded-md`, subtle slate border, no dot) distinct from status pills.
 */
export function CategoryBadge({
  label,
  title,
  maxWidthClass = 'max-w-full sm:max-w-[160px]',
  className = '',
}: CategoryBadgeProps) {
  return (
    <span
      title={title ?? label}
      className={`inline-flex h-6 px-2.5 rounded-md text-[11px] font-medium leading-none border border-slate-200/90 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 items-center whitespace-nowrap shrink-0 align-middle ${maxWidthClass} ${className}`}
    >
      <span className="truncate">{label}</span>
    </span>
  );
}

export interface FilterChipProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  label: string;
  selected?: boolean;
  count?: number | string;
  countTone?: BadgeTone;
  icon?: React.ReactNode;
  size?: 'sm' | 'md';
}

const FILTER_CHIP_COUNT_TONE: Record<BadgeTone, string> = {
  success: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60',
  danger: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/60',
  warning: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60',
  neutral: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700',
  info: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/60',
  brand: 'bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 border border-brand-200/70 dark:border-brand-800/60',
  purple: 'bg-purple-50 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border border-purple-200/70 dark:border-purple-800/60',
};

/**
 * Interactive filter chip button (never disguised as a static StatusBadge; supports hover, focus-visible, aria-pressed).
 */
export function FilterChip({
  label,
  selected = false,
  count,
  countTone = 'neutral',
  icon,
  size = 'md',
  className = '',
  type = 'button',
  ...buttonProps
}: FilterChipProps) {
  const sizeClass = size === 'sm' ? 'h-8 px-2.5 text-xs' : 'h-9 px-3 text-xs';

  return (
    <button
      type={type}
      aria-pressed={selected}
      className={`inline-flex items-center gap-1.5 ${sizeClass} rounded-xl whitespace-nowrap shrink-0 transition-colors cursor-pointer select-none focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1 ${
        selected
          ? 'bg-brand-500 text-white font-semibold border border-brand-500 shadow-xs'
          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600'
      } ${className}`}
      {...buttonProps}
    >
      {icon && <span className="inline-flex items-center shrink-0">{icon}</span>}
      <span>{label}</span>
      {count !== undefined && count !== null && (
        <span
          className={`inline-flex items-center justify-center h-[18px] min-w-[20px] px-1.5 rounded-full text-[10px] font-bold leading-none tabular-nums ${
            selected ? 'bg-white text-slate-900' : FILTER_CHIP_COUNT_TONE[countTone]
          }`}
        >
          {count}
        </span>
      )}
    </button>
  );
}
