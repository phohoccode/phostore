'use client';

import React, { useState, useMemo } from 'react';
import {
  MessageSquare,
  Sparkles,
  ShoppingBag,
  HelpCircle,
  AlertTriangle,
  RotateCcw,
  Eye,
  Search,
  CheckCircle2,
  Tag,
  Store,
} from 'lucide-react';
import { BotContentField } from '@sumistore/contracts';

interface BotMessagesSectionProps {
  fields: Array<BotContentField & { value: string; overridden: boolean }>;
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  onPreview: (key: string, description: string, value: string) => void;
  onResetKey: (key: string, description: string, defaultValue: string) => void;
  isOwner: boolean;
}

type MessageCategory = 'all' | 'welcome' | 'menu' | 'orders' | 'support' | 'errors';

interface CategoryTab {
  id: MessageCategory;
  label: string;
  icon: React.ReactNode;
  count: number;
}

export function BotMessagesSection({
  fields,
  values,
  onChange,
  onPreview,
  onResetKey,
  isOwner,
}: BotMessagesSectionProps) {
  const [selectedCategory, setSelectedCategory] = useState<MessageCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Filter out command_description fields (those are in the commands section)
  const textFields = useMemo(() => {
    return (fields || []).filter((f) => f.type !== 'command_description');
  }, [fields]);

  // Determine category for each field
  const getFieldCategory = (key: string): MessageCategory => {
    if (key.startsWith('store.') || key.startsWith('welcome.')) return 'welcome';
    if (key.startsWith('menu.')) return 'menu';
    if (key.startsWith('orders.')) return 'orders';
    if (key.startsWith('support.') || key.startsWith('help.') || key.startsWith('terms.')) return 'support';
    if (key.startsWith('catalog.') || key.startsWith('errors.')) return 'errors';
    return 'welcome';
  };

  const categories: CategoryTab[] = [
    {
      id: 'all',
      label: 'Tất cả tin nhắn',
      icon: <MessageSquare className="w-3.5 h-3.5" />,
      count: textFields.length,
    },
    {
      id: 'welcome',
      label: 'Chào mừng & Tên Shop',
      icon: <Store className="w-3.5 h-3.5" />,
      count: textFields.filter((f) => getFieldCategory(f.key) === 'welcome').length,
    },
    {
      id: 'menu',
      label: 'Nhãn nút bấm Menu',
      icon: <Tag className="w-3.5 h-3.5" />,
      count: textFields.filter((f) => getFieldCategory(f.key) === 'menu').length,
    },
    {
      id: 'orders',
      label: 'Đơn hàng & Tra cứu',
      icon: <ShoppingBag className="w-3.5 h-3.5" />,
      count: textFields.filter((f) => getFieldCategory(f.key) === 'orders').length,
    },
    {
      id: 'support',
      label: 'Hỗ trợ, Hướng dẫn & Điều khoản',
      icon: <HelpCircle className="w-3.5 h-3.5" />,
      count: textFields.filter((f) => getFieldCategory(f.key) === 'support').length,
    },
    {
      id: 'errors',
      label: 'Thông báo trống & Lỗi',
      icon: <AlertTriangle className="w-3.5 h-3.5" />,
      count: textFields.filter((f) => getFieldCategory(f.key) === 'errors').length,
    },
  ];

  // Filter fields based on category and search query
  const filteredFields = useMemo(() => {
    return textFields.filter((field) => {
      const matchCategory = selectedCategory === 'all' || getFieldCategory(field.key) === selectedCategory;
      if (!matchCategory) return false;

      if (!searchQuery.trim()) return true;
      const query = searchQuery.toLowerCase();
      const matchKey = field.key.toLowerCase().includes(query);
      const matchDesc = field.description.toLowerCase().includes(query);
      const matchVal = (values[field.key] ?? field.value).toLowerCase().includes(query);
      return matchKey || matchDesc || matchVal;
    });
  }, [textFields, selectedCategory, searchQuery, values]);

  return (
    <div className="space-y-4">
      {/* Category Tabs & Search Bar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-slate-200/90 shadow-subtle">
        {/* Category Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-none">
          {categories.map((cat) => {
            const isActive = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-brand-500 text-white shadow-xs'
                    : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200/60'
                }`}
              >
                {cat.icon}
                <span>{cat.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full whitespace-nowrap shrink-0 ${
                    isActive ? 'bg-white/20 text-white' : 'bg-slate-200/70 text-slate-600'
                  }`}
                >
                  {cat.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search Input */}
        <div className="relative w-full lg:w-64 shrink-0">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo từ khóa hoặc mã..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
        </div>
      </div>

      {/* Empty Search Result */}
      {filteredFields.length === 0 && (
        <div className="p-8 text-center rounded-2xl bg-white border border-slate-200/90 shadow-subtle space-y-2">
          <MessageSquare className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">Không tìm thấy nội dung phù hợp</p>
          <p className="text-xs text-slate-400">Hãy thử tìm với từ khóa khác hoặc chuyển danh mục.</p>
        </div>
      )}

      {/* Fields List */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-subtle divide-y divide-slate-100 overflow-hidden">
        {filteredFields.map((field) => {
          const currentValue = values[field.key] ?? field.value;
          const isOverridden = field.overridden || currentValue !== field.default;
          const isEditedLocally = currentValue !== field.value;

          // Validation
          const hasAngleBrackets = /[<>]/.test(currentValue);
          const isTooLong = currentValue.length > field.maxLength;
          const isMultiLine = field.maxLength > 100 || field.default.includes('\n');

          // Variable checks
          let variableError: string | null = null;
          if (field.variables.length > 0) {
            for (const v of field.variables) {
              if (!currentValue.includes(`{${v}}`)) {
                variableError = `Bắt buộc phải chứa biến {${v}}`;
              }
            }
          }
          const hasError = hasAngleBrackets || isTooLong || Boolean(variableError);

          return (
            <div
              key={field.key}
              className="p-4 sm:p-5 space-y-3 hover:bg-slate-50/50 transition-colors"
            >
              {/* Field Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs sm:text-sm font-bold text-slate-900">
                      {field.description}
                    </span>
                    <code className="text-[11px] font-mono text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">
                      {field.key}
                    </code>

                    {isEditedLocally ? (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap shrink-0">
                        Chưa lưu
                      </span>
                    ) : isOverridden ? (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap shrink-0">
                        Đã tùy chỉnh
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200 whitespace-nowrap shrink-0">
                        Mặc định
                      </span>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1.5 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => onPreview(field.key, field.description, currentValue)}
                    title="Xem trước hiển thị tin nhắn"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5 text-slate-500" />
                    <span>Xem trước</span>
                  </button>

                  {(isOverridden || isEditedLocally) && (
                    <button
                      type="button"
                      onClick={() => onResetKey(field.key, field.description, field.default)}
                      disabled={!isOwner}
                      title="Khôi phục giá trị mặc định"
                      className="p-1.5 rounded-xl text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Input Area */}
              <div className="space-y-1.5">
                {isMultiLine ? (
                  <textarea
                    rows={field.maxLength > 600 ? 5 : field.maxLength > 250 ? 3 : 2}
                    value={currentValue}
                    onChange={(e) => onChange(field.key, e.target.value)}
                    disabled={!isOwner}
                    maxLength={field.maxLength}
                    placeholder={field.default}
                    className={`w-full p-3 text-xs sm:text-sm rounded-xl border bg-white text-slate-900 placeholder:text-slate-400 font-sans leading-relaxed transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-50 disabled:cursor-not-allowed ${
                      hasError ? 'border-rose-300 ring-2 ring-rose-500/10' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  />
                ) : (
                  <input
                    type="text"
                    value={currentValue}
                    onChange={(e) => onChange(field.key, e.target.value)}
                    disabled={!isOwner}
                    maxLength={field.maxLength}
                    placeholder={field.default}
                    className={`w-full px-3.5 py-2 text-xs sm:text-sm rounded-xl border bg-white text-slate-900 placeholder:text-slate-400 font-sans transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:bg-slate-50 disabled:cursor-not-allowed ${
                      hasError ? 'border-rose-300 ring-2 ring-rose-500/10' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  />
                )}

                {/* Validation Warnings */}
                {hasAngleBrackets && (
                  <p className="text-[11px] text-rose-600 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>Không dùng ký tự &lt; hoặc &gt; (tin nhắn Bot hiển thị dưới dạng văn bản thuần).</span>
                  </p>
                )}
                {variableError && (
                  <p className="text-[11px] text-rose-600 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>{variableError}</span>
                  </p>
                )}

                {/* Footer helpers & Counter */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <div className="flex items-center gap-2">
                    {field.variables.length > 0 && (
                      <span className="text-brand-700 bg-brand-50 border border-brand-200 px-2 py-0.5 rounded-md text-[10px]">
                        Biến hỗ trợ:{' '}
                        <code className="font-mono font-semibold">
                          {field.variables.map((v) => `{${v}}`).join(', ')}
                        </code>
                      </span>
                    )}
                    <span className="truncate max-w-md hidden sm:inline">
                      Mặc định: <span className="text-slate-600">{field.default.replace(/\n/g, ' ↵ ')}</span>
                    </span>
                  </div>

                  <span
                    className={`tabular-nums ${
                      currentValue.length >= field.maxLength
                        ? 'text-amber-600 font-bold'
                        : 'text-slate-400'
                    }`}
                  >
                    {currentValue.length}/{field.maxLength}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

