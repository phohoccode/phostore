'use client';

import React from 'react';
import { cn } from '@/lib/utils';

export interface StyledSelectOption {
  value: string;
  label: string;
}

export interface StyledSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: readonly StyledSelectOption[];
  ariaLabel: string;
  icon: React.ReactNode;
  wrapperClassName?: string;
  className?: string;
}

/**
 * Native <select> overlaid on a flex-aligned visual box so label centering
 * and custom icons render identically across browsers without native caret overlap.
 */
export function StyledSelect({
  value,
  onChange,
  options,
  ariaLabel,
  icon,
  wrapperClassName,
  className,
}: StyledSelectProps) {
  const selectedLabel = options.find((opt) => opt.value === value)?.label ?? options[0]?.label ?? '';

  return (
    <div className={cn('relative', wrapperClassName)}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={ariaLabel}
        className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <div
        aria-hidden="true"
        className={cn(
          'form-field flex w-full items-center justify-between gap-2 border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition',
          'peer-focus-visible:border-[var(--form-focus-color)] peer-focus-visible:ring-2 peer-focus-visible:ring-[color-mix(in_srgb,var(--form-focus-color)_30%,transparent)]',
          className,
        )}
      >
        <span className="min-w-0 truncate">{selectedLabel}</span>
        <span className="shrink-0 text-slate-400">{icon}</span>
      </div>
    </div>
  );
}
