'use client';

import React from 'react';
import { Tag, FileText, Power, Trash2, RotateCcw, AlertTriangle } from 'lucide-react';

interface ProductPriceContentSectionProps {
  customTitle: string;
  description: string;
  status: 'ACTIVE' | 'DISABLED' | string;
  titleError: string | null;
  isDirty: boolean;
  onChangeTitle: (value: string) => void;
  onChangeDescription: (value: string) => void;
  onClearDescription: () => void;
  onToggleStatus: () => void;
  onResetForm: () => void;
}

export function ProductPriceContentSection({
  customTitle,
  description,
  status,
  titleError,
  isDirty,
  onChangeTitle,
  onChangeDescription,
  onClearDescription,
  onToggleStatus,
  onResetForm,
}: ProductPriceContentSectionProps) {
  return (
    <>
      <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
        <label
          htmlFor="custom-title-input"
          className="block text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5"
        >
          <Tag className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
          Tên hiển thị
        </label>
        <input
          id="custom-title-input"
          aria-invalid={!!titleError}
          aria-describedby={titleError ? 'product-title-error' : undefined}
          maxLength={300}
          type="text"
          value={customTitle}
          onChange={(e) => onChangeTitle(e.target.value)}
          placeholder="Nhập tên thân thiện cho khách..."
          className="form-field w-full px-3.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 transition-colors"
        />
        {titleError && (
          <p id="product-title-error" role="alert" className="text-xs text-rose-600 dark:text-rose-400">
            {titleError}
          </p>
        )}
        <p className="text-[11px] text-slate-400 dark:text-slate-500">
          Tên ngắn gọn giúp khách hàng dễ chọn gói
        </p>
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <label
            htmlFor="desc-input"
            className="block text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5 min-w-0"
          >
            <FileText className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
            <span>Mô tả chi tiết quyền lợi & bảo hành</span>
          </label>
          <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium shrink-0">
            {description.length.toLocaleString('vi-VN')} / 10.000 ký tự
          </span>
        </div>
        <textarea
          id="desc-input"
          maxLength={10000}
          rows={7}
          value={description}
          onChange={(e) => onChangeDescription(e.target.value)}
          placeholder="Nhập mô tả sản phẩm, quyền lợi bảo hành, lưu ý sử dụng (có thể dùng # tiêu đề, - gạch đầu dòng, **in đậm**)..."
          className="form-textarea w-full px-3.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 transition-colors min-h-[160px] resize-y leading-relaxed"
        />
        <div className="flex items-center justify-between gap-3 pt-0.5">
          <p className="text-[11px] text-slate-400 dark:text-slate-500 leading-normal">
            Hỗ trợ định dạng cơ bản (# tiêu đề, - gạch đầu dòng, **in đậm**) hiển thị trực tiếp trên Website.
          </p>
          {description ? (
            <button
              type="button"
              onClick={onClearDescription}
              title="Xóa nội dung mô tả"
              aria-label="Xóa nội dung mô tả"
              className="control-compact inline-flex items-center gap-1.5 px-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 bg-rose-50/70 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 border border-rose-200/80 dark:border-rose-900/60 transition-colors shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Xóa mô tả</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="p-3.5 rounded-none bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Power className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 shrink-0" />
            Trạng thái mở bán
          </span>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {status === 'ACTIVE'
              ? 'Khách hàng có thể bấm mua gói này'
              : 'Gói này đang ẩn khỏi cửa hàng'}
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleStatus}
          className={`control px-3 text-xs font-semibold transition-colors justify-center shrink-0 ${
            status === 'ACTIVE'
              ? 'bg-emerald-600 text-white'
              : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
          }`}
        >
          {status === 'ACTIVE' ? 'Đang bán' : 'Tạm ẩn'}
        </button>
      </div>

      {isDirty && (
        <div className="p-2.5 rounded-none bg-slate-100 dark:bg-slate-800/80 text-[11px] text-slate-600 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
          <span>Bạn có thay đổi chưa lưu.</span>
          <button
            type="button"
            onClick={onResetForm}
            className="control-text text-brand-700 dark:text-brand-400 hover:underline inline-flex items-center gap-1 font-medium"
          >
            <RotateCcw className="w-3 h-3" />
            Khôi phục
          </button>
        </div>
      )}
    </>
  );
}

export function ProductPriceDiscardModal({
  onContinueEditing,
  onDiscard,
}: {
  onContinueEditing: () => void;
  onDiscard: () => void;
}) {
  return (
    <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-dialog-backdrop">
      <div className="bg-white dark:bg-slate-900 rounded-none p-5 border border-slate-200 dark:border-slate-800 max-w-sm w-full space-y-3 animate-dialog-modal">
        <div className="w-10 h-10 rounded-none bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-200 dark:border-amber-800/60">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Hủy bỏ thay đổi chưa lưu?
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Các thông tin giá bán và mô tả bạn vừa chỉnh sửa sẽ bị hủy và không được lưu. Bạn có chắc muốn đóng?
          </p>
        </div>
        <div className="pt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={onContinueEditing}
            className="control flex-1 px-3 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors justify-center"
          >
            Tiếp tục sửa
          </button>
          <button
            type="button"
            onClick={onDiscard}
            className="control flex-1 px-3 bg-rose-600 hover:bg-rose-700 text-xs font-semibold text-white transition-colors justify-center"
          >
            Hủy thay đổi
          </button>
        </div>
      </div>
    </div>
  );
}
