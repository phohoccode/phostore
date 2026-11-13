'use client';

import React from 'react';
import Link from 'next/link';

interface CustomerAuthCardProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function CustomerAuthCard({
  title,
  subtitle,
  children,
  footer,
}: CustomerAuthCardProps) {
  return (
    <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-card transition-all">
      {/* Brand icon & title */}
      <div className="mb-6 text-center">
        <Link
          href="/"
          className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-500 text-white font-bold text-xl shadow-md shadow-brand-500/25 transition hover:scale-105 active:scale-95"
        >
          P
        </Link>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1.5 text-xs sm:text-sm text-slate-500 leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>

      {/* Main card body */}
      <div>{children}</div>

      {/* Optional footer */}
      {footer && (
        <div className="mt-6 border-t border-slate-100 pt-5 text-center text-xs text-slate-500">
          {footer}
        </div>
      )}
    </div>
  );
}

