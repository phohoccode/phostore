'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { ProductDescription, type ProductDescriptionProps } from './product-description';
import { cn } from '@/lib/utils';

const DEFAULT_COLLAPSED_HEIGHT_PX = 320;
const OVERFLOW_TOLERANCE_PX = 24;

function estimateLongContent(content?: string | null): boolean {
  const trimmed = content?.trim();
  if (!trimmed) return false;
  if (trimmed.length > 700) return true;
  return trimmed.split(/\r?\n/).length > 10;
}

export interface ExpandableProductDescriptionProps extends ProductDescriptionProps {
  /** Max visible height (in px) before collapsing long descriptions. */
  collapsedHeight?: number;
}

/**
 * ExpandableProductDescription
 *
 * Wraps ProductDescription with an automatic "Xem thêm / Thu gọn" toggle
 * when the rendered description exceeds the comfortable viewport height.
 */
export function ExpandableProductDescription({
  content,
  collapsedHeight = DEFAULT_COLLAPSED_HEIGHT_PX,
  className,
  ...props
}: ExpandableProductDescriptionProps) {
  const contentId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(() => estimateLongContent(content));

  useEffect(() => {
    setExpanded(false);
    setIsOverflowing(estimateLongContent(content));
  }, [content]);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;

    const measure = () => {
      setIsOverflowing(el.scrollHeight > collapsedHeight + OVERFLOW_TOLERANCE_PX);
    };

    measure();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [content, collapsedHeight]);

  const isCollapsed = isOverflowing && !expanded;

  const handleToggle = () => {
    if (expanded && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.top < 0) {
        containerRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
    setExpanded((prev) => !prev);
  };

  return (
    <div ref={containerRef} className={cn('space-y-4', className)}>
      <div
        id={contentId}
        className={cn('relative', isCollapsed && 'overflow-hidden')}
        style={isCollapsed ? { maxHeight: `${collapsedHeight}px` } : undefined}
      >
        <div ref={contentRef}>
          <ProductDescription content={content} {...props} />
        </div>

        {isCollapsed && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-white via-white/85 to-transparent"
          />
        )}
      </div>

      {isOverflowing && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={handleToggle}
            aria-expanded={expanded}
            aria-controls={contentId}
            className="control inline-flex items-center gap-1.5 border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            {expanded ? (
              <>
                <span>Thu gọn</span>
                <ChevronUp className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              </>
            ) : (
              <>
                <span>Xem thêm</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
