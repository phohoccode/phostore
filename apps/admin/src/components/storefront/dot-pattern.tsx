'use client';

import React, { useId } from 'react';
import { cn } from '@/lib/utils';

export interface DotPatternProps extends React.SVGProps<SVGSVGElement> {
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  cx?: number;
  cy?: number;
  cr?: number;
  className?: string;
  glow?: boolean;
}

/**
 * Magic UI Dot Pattern Component
 * Lightweight, accessible, vector-sharp SVG dot grid pattern.
 * Reference: https://magicui.design/docs/components/dot-pattern
 */
export function DotPattern({
  width = 24,
  height = 24,
  x = 0,
  y = 0,
  cx = 1,
  cy = 1,
  cr = 1,
  className,
  glow = false,
  ...props
}: DotPatternProps) {
  const id = useId();

  return (
    <svg
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-0 h-full w-full',
        className,
      )}
      {...props}
    >
      <defs>
        <pattern
          id={id}
          width={width}
          height={height}
          patternUnits="userSpaceOnUse"
          patternContentUnits="userSpaceOnUse"
          x={x}
          y={y}
        >
          <circle id="pattern-circle" cx={cx} cy={cy} r={cr} />
        </pattern>
      </defs>
      <rect width="100%" height="100%" strokeWidth={0} fill={`url(#${id})`} />
    </svg>
  );
}

/**
 * Storefront Customer Dot Pattern Background
 * Fixed behind customer content with subtle, low-contrast slate (#64748B) dots (opacity ~0.12)
 * and a soft radial mask fade (Magic UI Subtle Background).
 * Does not capture pointer events, creates no horizontal scroll, and causes no layout shift.
 */
export function DotPatternBackground({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none fixed inset-0 z-0 overflow-hidden select-none',
        className,
      )}
      style={{
        // Smooth radial fade: soft illumination at upper-center, fading naturally to 0 towards edges
        WebkitMaskImage:
          'radial-gradient(ellipse 80% 65% at 50% 20%, rgba(0,0,0,1) 15%, rgba(0,0,0,0.4) 50%, rgba(0,0,0,0) 80%)',
        maskImage:
          'radial-gradient(ellipse 80% 65% at 50% 20%, rgba(0,0,0,1) 15%, rgba(0,0,0,0.4) 50%, rgba(0,0,0,0) 80%)',
      }}
    >
      <DotPattern
        width={24}
        height={24}
        cx={1}
        cy={1}
        cr={1}
        className="fill-[#64748B] opacity-[0.12] dark:fill-slate-400 dark:opacity-[0.10] transition-opacity duration-300"
      />
    </div>
  );
}
