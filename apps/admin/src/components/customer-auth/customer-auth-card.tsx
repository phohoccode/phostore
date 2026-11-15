'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';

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
    <div className="w-full max-w-md py-4 sm:py-6 transition-all">
      {/* Brand icon & title */}
      <div className="mb-6 text-center">
        <Link
          href="/"
          className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl shadow-md shadow-brand-500/25 transition hover:scale-105 active:scale-95"
        >
          <Image
            src="/icons/icon-192x192.png"
            alt="PhoStore Logo"
            width={48}
            height={48}
            priority
            className="h-12 w-12 rounded-2xl object-contain"
          />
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

