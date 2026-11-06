'use client';

import React, { useState } from 'react';
import { FileText, BookOpen, Shield, ChevronDown, ChevronUp } from 'lucide-react';
import { CustomerOrderWebView } from '@sumistore/contracts';

interface ProductInfoAccordionProps {
  order: CustomerOrderWebView;
}

interface SectionProps {
  title: string;
  icon: React.ReactNode;
  content: string | null;
  defaultExpanded?: boolean;
}

function ExpandableSection({ title, icon, content, defaultExpanded = true }: SectionProps) {
  const [isOpen, setIsOpen] = useState(defaultExpanded);
  const [isFullText, setIsFullText] = useState(false);

  if (!content || !content.trim()) {
    return null;
  }

  const trimmed = content.trim();
  const isLong = trimmed.length > 220;

  return (
    <div className="rounded-xl border border-slate-200/80 bg-white overflow-hidden transition-all">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between p-3.5 sm:p-4 text-left hover:bg-slate-50/70 transition-colors gap-2"
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
            {icon}
          </div>
          <span className="text-xs sm:text-sm font-bold text-slate-800">
            {title}
          </span>
        </div>
        <div className="text-slate-400">
          {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </div>
      </button>

      {isOpen && (
        <div className="px-4 pb-4 pt-1 border-t border-slate-100 text-xs sm:text-sm text-slate-600 leading-relaxed">
          <div className={`whitespace-pre-line break-words ${!isFullText && isLong ? 'line-clamp-4' : ''}`}>
            {trimmed}
          </div>

          {isLong && (
            <button
              type="button"
              onClick={() => setIsFullText(!isFullText)}
              className="mt-2 text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1 focus:outline-none"
            >
              {isFullText ? 'Thu gọn' : 'Xem thêm...'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function ProductInfoAccordion({ order }: ProductInfoAccordionProps) {
  const hasAnyContent = Boolean(
    order.description?.trim() ||
    order.usageGuide?.trim() ||
    order.warranty?.trim()
  );

  if (!hasAnyContent) {
    return null;
  }

  return (
    <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle p-4 sm:p-5 space-y-3">
      <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
        <FileText className="w-4 h-4 text-brand-600" />
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
          Thông tin chi tiết sản phẩm
        </h3>
      </div>

      <div className="space-y-2.5">
        <ExpandableSection
          title="Mô tả sản phẩm"
          icon={<FileText className="w-3.5 h-3.5" />}
          content={order.description}
          defaultExpanded={true}
        />

        <ExpandableSection
          title="Hướng dẫn sử dụng"
          icon={<BookOpen className="w-3.5 h-3.5" />}
          content={order.usageGuide}
          defaultExpanded={true}
        />

        <ExpandableSection
          title="Chính sách bảo hành"
          icon={<Shield className="w-3.5 h-3.5" />}
          content={order.warranty}
          defaultExpanded={false}
        />
      </div>
    </div>
  );
}

