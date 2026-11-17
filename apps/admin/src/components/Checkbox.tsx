'use client';

import React from 'react';
import { Check } from 'lucide-react';

export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  wrapperClassName?: string;
}

/** Custom SumiStore Admin checkbox with native accessibility and focus ring. */
export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  function Checkbox({ className = '', wrapperClassName = '', ...props }, ref) {
    return (
      <span
        className={`relative inline-flex items-center justify-center shrink-0 w-4 h-4 ${wrapperClassName}`}
      >
        <input
          ref={ref}
          type="checkbox"
          {...props}
          className={`peer appearance-none w-4 h-4 rounded-[5px] border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 transition-colors duration-75 cursor-pointer hover:border-slate-400 dark:hover:border-slate-500 checked:bg-brand-600 checked:border-brand-600 hover:checked:bg-brand-700 hover:checked:border-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/35 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
        />
        <Check
          aria-hidden="true"
          className="pointer-events-none absolute w-3 h-3 text-white stroke-[3] opacity-0 peer-checked:opacity-100"
        />
      </span>
    );
  },
);

