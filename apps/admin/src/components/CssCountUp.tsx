'use client';

import React from 'react';
import { cn } from '@/lib/utils';

export const MAX_CSS_COUNT_TARGET = 999_999_999;

export interface ParsedDisplayMetric {
  target: number;
  prefix: string;
  suffix: string;
  grouped: boolean;
  displayText: string;
}

/**
 * Extracts a single non-negative integer metric (supporting vi-VN thousand dot grouping
 * such as "1.250.000 ₫" or unit suffixes such as "24 gói") for pure CSS count-up animation.
 * Returns null for non-numeric strings, negatives, decimals, multi-number labels, or values > 999,999,999.
 */
export function parseDisplayMetric(value: string | number | null | undefined): ParsedDisplayMetric | null {
  if (value === null || value === undefined) return null;

  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0 || value > MAX_CSS_COUNT_TARGET) {
      return null;
    }
    return {
      target: value,
      prefix: '',
      suffix: '',
      grouped: value >= 1000,
      displayText: value >= 1000 ? new Intl.NumberFormat('vi-VN').format(value) : String(value),
    };
  }

  const trimmed = value.trim();
  if (!trimmed) return null;

  // Reject multi-number ranges/dates or leading minus sign
  if (trimmed.startsWith('-')) return null;

  // Match prefix (non-digit/non-dot/non-minus), integer with optional vi-VN dot thousand groups or plain digits, and suffix without extra digits
  const groupedMatch = /^([^\d-]*?)(\d{1,3}(?:\.\d{3})+)(.*)$/.exec(trimmed);
  if (groupedMatch) {
    const [, prefix, numRaw, suffix] = groupedMatch;
    if (/\d/.test(suffix!) || suffix!.startsWith('.')) return null;
    const parsed = Number.parseInt(numRaw!.replace(/\./g, ''), 10);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_CSS_COUNT_TARGET) return null;
    return {
      target: parsed,
      prefix: prefix!,
      suffix: suffix!,
      grouped: true,
      displayText: value,
    };
  }

  const plainMatch = /^([^\d-]*?)(\d+)(.*)$/.exec(trimmed);
  if (plainMatch) {
    const [, prefix, numRaw, suffix] = plainMatch;
    // Do not animate decimal strings like "12.5%" or ranges containing other numbers
    if (/\d/.test(suffix!) || suffix!.startsWith('.') || suffix!.startsWith(',')) return null;
    const parsed = Number.parseInt(numRaw!, 10);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_CSS_COUNT_TARGET) return null;
    return {
      target: parsed,
      prefix: prefix!,
      suffix: suffix!,
      grouped: false,
      displayText: value,
    };
  }

  return null;
}

export interface CssCountUpProps {
  value: string | number | null | undefined;
  fallback?: string;
  durationMs?: number;
  delayMs?: number;
  className?: string;
}

export function CssCountUp({
  value,
  fallback = '—',
  durationMs = 700,
  delayMs = 0,
  className,
}: CssCountUpProps) {
  const parsed = parseDisplayMetric(value);

  if (!parsed || parsed.target === 0) {
    const text =
      value === null || value === undefined || value === ''
        ? fallback
        : typeof value === 'number'
          ? String(value)
          : value;
    return <span className={cn('tabular-nums', className)}>{text}</span>;
  }

  const cssVars = {
    '--count-target': parsed.target,
    '--count-duration': `${durationMs}ms`,
    '--count-delay': `${delayMs}ms`,
  } as React.CSSProperties;

  return (
    <span
      className={cn('css-count-up', className)}
      data-count-animated="true"
      data-count-mode={parsed.grouped ? 'grouped' : 'simple'}
      style={cssVars}
    >
      <span className="css-count-fallback">{parsed.displayText}</span>
      <span aria-hidden="true" className="css-count-visual">
        {parsed.prefix ? <span className="css-count-affix">{parsed.prefix}</span> : null}
        {parsed.grouped ? (
          <>
            <span className="css-count-seg css-count-seg-b" />
            <span className="css-count-seg css-count-seg-m-raw" />
            <span className="css-count-seg css-count-seg-m-pad" />
            <span className="css-count-seg css-count-seg-k-raw" />
            <span className="css-count-seg css-count-seg-k-pad" />
            <span className="css-count-seg css-count-seg-u-raw" />
            <span className="css-count-seg css-count-seg-u-pad" />
          </>
        ) : (
          <span className="css-count-simple" />
        )}
        {parsed.suffix ? <span className="css-count-affix">{parsed.suffix}</span> : null}
      </span>
    </span>
  );
}
