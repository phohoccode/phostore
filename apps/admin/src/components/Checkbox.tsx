'use client';

import React from 'react';

export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  wrapperClassName?: string;
}

/** Native checkbox with an alignment wrapper for existing layouts. */
export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  function Checkbox({ className = '', wrapperClassName = '', ...props }, ref) {
    return (
      <span className={`inline-flex shrink-0 items-center ${wrapperClassName}`}>
        <input ref={ref} type="checkbox" {...props} className={`form-choice ${className}`} />
      </span>
    );
  },
);

