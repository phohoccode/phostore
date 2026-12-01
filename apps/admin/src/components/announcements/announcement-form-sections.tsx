'use client';

import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  ExternalLink,
  FileText,
  Info,
  Layers,
  Sparkles,
} from 'lucide-react';
import type { AnnouncementKind, AnnouncementPlacement } from '@sumistore/contracts';

const ANNOUNCEMENT_KIND_OPTIONS = [
  { kind: 'INFO', label: 'Thông tin chung', icon: Info, color: 'text-sky-600' },
  { kind: 'PROMOTION', label: 'Khuyến mại / Ưu đãi', icon: Sparkles, color: 'text-emerald-600' },
  { kind: 'MAINTENANCE', label: 'Bảo trì hệ thống', icon: AlertTriangle, color: 'text-amber-600' },
  { kind: 'IMPORTANT', label: 'Quan trọng / Khẩn cấp', icon: AlertCircle, color: 'text-rose-600' },
] as const;

const PLACEMENT_OPTIONS = [
  { p: 'BAR', label: 'Thanh thông báo nổi bật', desc: 'Đầu trang web' },
  { p: 'CENTER', label: 'Trung tâm thông báo', desc: 'Chuông & danh sách' },
  { p: 'MODAL', label: 'Hộp thoại bật lên', desc: 'Tự động mở 1 lần' },
] as const;

export function AnnouncementContentSection({
  title,
  setTitle,
  body,
  setBody,
  errors,
}: {
  title: string;
  setTitle: (v: string) => void;
  body: string;
  setBody: (v: string) => void;
  errors: Record<string, string>;
}) {
  return (
    <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3.5">
      <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
        <FileText className="w-4 h-4 text-slate-500 dark:text-slate-400" />
        Thông tin nội dung
      </h4>

      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <label
            htmlFor="announcement-title"
            className="text-xs font-bold text-slate-700 dark:text-slate-300"
          >
            Tiêu đề thông báo <span className="text-rose-500">*</span>
          </label>
          <span className="text-[10px] text-slate-400 tabular-nums">{title.length}/160</span>
        </div>
        <input
          id="announcement-title"
          type="text"
          value={title}
          maxLength={160}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="VD: Lịch bảo trì hệ thống thanh toán VietQR"
          aria-invalid={!!errors.title}
          className={`form-field w-full px-3 bg-slate-50 dark:bg-slate-800 border text-xs text-slate-900 dark:text-slate-100 transition-all ${
            errors.title ? 'border-rose-400' : 'border-slate-200 dark:border-slate-700'
          }`}
        />
        {errors.title && <p className="text-[11px] text-rose-600 font-medium">{errors.title}</p>}
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <label
            htmlFor="announcement-body"
            className="text-xs font-bold text-slate-700 dark:text-slate-300"
          >
            Nội dung chi tiết <span className="text-rose-500">*</span>
          </label>
          <span className="text-[10px] text-slate-400 tabular-nums">{body.length}/10000</span>
        </div>
        <textarea
          id="announcement-body"
          value={body}
          rows={4}
          maxLength={10000}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Nhập nội dung đầy đủ của thông báo. Có thể dùng # tiêu đề, - gạch đầu dòng, **in đậm**, [tên liên kết](đường dẫn)..."
          aria-invalid={!!errors.body}
          className={`form-textarea w-full px-3 bg-slate-50 dark:bg-slate-800 border text-xs text-slate-900 dark:text-slate-100 transition-all leading-relaxed ${
            errors.body ? 'border-rose-400' : 'border-slate-200 dark:border-slate-700'
          }`}
        />
        {errors.body && <p className="text-[11px] text-rose-600 font-medium">{errors.body}</p>}
      </div>
    </div>
  );
}

export function AnnouncementTargetingSection({
  kind,
  setKind,
  placements,
  togglePlacement,
  priority,
  setPriority,
  errors,
}: {
  kind: AnnouncementKind;
  setKind: (v: AnnouncementKind) => void;
  placements: AnnouncementPlacement[];
  togglePlacement: (p: AnnouncementPlacement) => void;
  priority: number;
  setPriority: (v: number) => void;
  errors: Record<string, string>;
}) {
  return (
    <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3.5">
      <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
        <Layers className="w-4 h-4 text-slate-500 dark:text-slate-400" />
        Phân loại & Vị trí phát hành
      </h4>

      <div className="space-y-1.5">
        <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
          Phân loại thông báo <span className="text-rose-500">*</span>
        </label>
        <div className="grid grid-cols-2 gap-2">
          {ANNOUNCEMENT_KIND_OPTIONS.map((item) => {
            const ItemIcon = item.icon;
            const isSelected = kind === item.kind;
            return (
              <button
                key={item.kind}
                type="button"
                onClick={() => setKind(item.kind)}
                className={`control flex items-center gap-2 border text-left text-xs font-semibold transition-all px-2.5 ${
                  isSelected
                    ? 'bg-brand-50 dark:bg-brand-950/40 border-brand-500 text-brand-900 dark:text-brand-200'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
                }`}
              >
                <ItemIcon className={`w-4 h-4 shrink-0 ${item.color}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5 pt-1">
        <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
          Vị trí hiển thị <span className="text-rose-500">*</span>
        </label>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Chọn một hoặc nhiều vị trí hiển thị tới khách hàng.
        </p>
        <div className="grid sm:grid-cols-3 grid-cols-1 gap-2 pt-1">
          {PLACEMENT_OPTIONS.map((item) => {
            const isChecked = placements.includes(item.p);
            return (
              <button
                key={item.p}
                type="button"
                onClick={() => togglePlacement(item.p)}
                className={`p-3 rounded-none border text-left transition-all flex flex-col justify-between ${
                  isChecked
                    ? 'bg-brand-50/60 dark:bg-brand-950/40 border-brand-500 text-brand-900 dark:text-brand-200'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold">{item.label}</span>
                    <span
                      className={`w-3.5 h-3.5 flex-shrink-0 rounded-none flex items-center justify-center border text-[10px] ${
                        isChecked
                          ? 'bg-brand-600 border-brand-600 text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {isChecked && '✓'}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">{item.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
        {errors.placements && (
          <p className="text-[11px] text-rose-600 font-medium">{errors.placements}</p>
        )}
      </div>

      <div className="space-y-1.5 pt-1">
        <div className="flex items-center justify-between">
          <label
            htmlFor="announcement-priority"
            className="text-xs font-bold text-slate-700 dark:text-slate-300"
          >
            Độ ưu tiên sắp xếp
          </label>
          <span className="text-[10px] text-slate-400">Từ -1000 đến 1000 (Mặc định: 0)</span>
        </div>
        <input
          id="announcement-priority"
          type="number"
          value={priority}
          min={-1000}
          max={1000}
          onChange={(e) => setPriority(Number(e.target.value))}
          className="form-field w-full px-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
        />
      </div>
    </div>
  );
}

export function AnnouncementCtaScheduleSection({
  ctaLabel,
  setCtaLabel,
  ctaUrl,
  setCtaUrl,
  startsAt,
  setStartsAt,
  endsAt,
  setEndsAt,
  errors,
}: {
  ctaLabel: string;
  setCtaLabel: (v: string) => void;
  ctaUrl: string;
  setCtaUrl: (v: string) => void;
  startsAt: string;
  setStartsAt: (v: string) => void;
  endsAt: string;
  setEndsAt: (v: string) => void;
  errors: Record<string, string>;
}) {
  return (
    <>
      <div className="pb-5 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
        <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
          <ExternalLink className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          Nút bấm hành động — Tùy chọn
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="space-y-1">
            <label
              htmlFor="announcement-cta-label"
              className="text-[11px] font-medium text-slate-600 dark:text-slate-400"
            >
              Tên nút
            </label>
            <input
              id="announcement-cta-label"
              type="text"
              value={ctaLabel}
              maxLength={80}
              onChange={(e) => setCtaLabel(e.target.value)}
              placeholder="VD: Xem sản phẩm"
              className="form-field-compact w-full px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
            />
            {errors.ctaLabel && <p className="text-[10px] text-rose-600">{errors.ctaLabel}</p>}
          </div>

          <div className="space-y-1">
            <label
              htmlFor="announcement-cta-url"
              className="text-[11px] font-medium text-slate-600 dark:text-slate-400"
            >
              Đường dẫn trang nội bộ
            </label>
            <input
              id="announcement-cta-url"
              type="text"
              value={ctaUrl}
              onChange={(e) => setCtaUrl(e.target.value)}
              placeholder="VD: /products hoặc /policies/warranty"
              className="form-field-compact w-full px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 font-mono"
            />
            {errors.ctaUrl && <p className="text-[10px] text-rose-600">{errors.ctaUrl}</p>}
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          Lịch trình hiển thị (Giờ địa phương)
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="space-y-1">
            <label
              htmlFor="announcement-starts-at"
              className="text-[11px] font-medium text-slate-600 dark:text-slate-400"
            >
              Bắt đầu hiển thị <span className="text-rose-500">*</span>
            </label>
            <input
              id="announcement-starts-at"
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className="form-field-compact w-full px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="announcement-ends-at"
              className="text-[11px] font-medium text-slate-600 dark:text-slate-400"
            >
              Kết thúc (Tùy chọn)
            </label>
            <input
              id="announcement-ends-at"
              type="datetime-local"
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
              className="form-field-compact w-full px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
            />
            {errors.endsAt && <p className="text-[10px] text-rose-600">{errors.endsAt}</p>}
          </div>
        </div>
      </div>
    </>
  );
}
