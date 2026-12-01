'use client';

import React, { type RefObject } from 'react';
import {
  X,
  AlertTriangle,
  CheckCircle,
  Loader2,
  Image as ImageIcon,
  UploadCloud,
  Trash2,
} from 'lucide-react';

interface ProductPriceImageSectionProps {
  productTitle: string;
  currentImageUrl: string | null;
  previewUrl: string | null;
  isUploadingImage: boolean;
  isDeletingImage: boolean;
  imageError: string | null;
  imageSuccess: string | null;
  showDeleteConfirm: boolean;
  isDragging: boolean;
  fileInputRef: RefObject<HTMLInputElement>;
  onClearError: () => void;
  onClearSuccess: () => void;
  onFileSelect: (file: File) => void;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  onDraggingChange: (dragging: boolean) => void;
}

export function ProductPriceImageSection({
  productTitle,
  currentImageUrl,
  previewUrl,
  isUploadingImage,
  isDeletingImage,
  imageError,
  imageSuccess,
  showDeleteConfirm,
  isDragging,
  fileInputRef,
  onClearError,
  onClearSuccess,
  onFileSelect,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
  onDraggingChange,
}: ProductPriceImageSectionProps) {
  return (
    <div className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-slate-800">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
          <ImageIcon className="w-4 h-4 text-brand-600 dark:text-brand-400" />
          Ảnh sản phẩm
        </div>
      </div>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
        Ảnh đại diện hiển thị trên trang chủ và chi tiết sản phẩm Website. Bot Telegram không sử dụng ảnh này.
      </p>

      {imageError && (
        <div className="px-3 py-2.5 rounded-none bg-rose-50/80 dark:bg-rose-950/40 border-l-2 border-rose-500 text-[11px] text-rose-700 dark:text-rose-400 flex items-center justify-between animate-fade-in">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{imageError}</span>
          </div>
          <button
            type="button"
            onClick={onClearError}
            aria-label="Đóng thông báo lỗi"
            className="control-icon text-rose-500 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-200 justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {imageSuccess && (
        <div className="px-3 py-2.5 rounded-none bg-emerald-50/80 dark:bg-emerald-950/40 border-l-2 border-emerald-500 text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center justify-between animate-fade-in">
          <div className="flex items-center gap-1.5">
            <CheckCircle className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{imageSuccess}</span>
          </div>
          <button
            type="button"
            onClick={onClearSuccess}
            aria-label="Đóng thông báo thành công"
            className="control-icon text-emerald-500 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-200 justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        aria-label="Chọn ảnh sản phẩm từ thiết bị"
        onChange={(e) => {
          if (e.target.files?.[0]) onFileSelect(e.target.files[0]);
          e.target.value = '';
        }}
      />

      {previewUrl || currentImageUrl ? (
        <div className="space-y-2.5">
          <div className="relative rounded-none border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-100 dark:bg-slate-800 aspect-16/10 flex items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl || currentImageUrl!}
              alt={productTitle}
              width={640}
              height={400}
              loading="lazy"
              decoding="async"
              className={`w-full h-full object-cover transition-opacity duration-200 ${
                isUploadingImage ? 'opacity-40' : 'opacity-100'
              }`}
            />
            {isUploadingImage && (
              <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs flex flex-col items-center justify-center gap-1.5 text-white">
                <Loader2 className="w-6 h-6 animate-spin text-white" />
                <span className="text-xs font-semibold">Đang tải ảnh lên...</span>
              </div>
            )}
          </div>

          {!showDeleteConfirm ? (
            <div className="flex items-center justify-between gap-2 pt-0.5 sm:flex-row flex-col">
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                JPG, PNG, WebP · Tối đa 5 MB
              </span>
              <div className="flex items-center gap-2 sm:w-auto w-full">
                <button
                  type="button"
                  disabled={isUploadingImage || isDeletingImage}
                  onClick={() => fileInputRef.current?.click()}
                  className="control px-2.5 flex-1 whitespace-nowrap justify-center border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors flex items-center gap-1.5"
                >
                  <UploadCloud className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  Thay ảnh
                </button>
                <button
                  type="button"
                  disabled={isUploadingImage || isDeletingImage}
                  onClick={onRequestDelete}
                  className="control px-2.5 flex-1 whitespace-nowrap justify-center border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-800 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 transition-colors flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Xóa ảnh
                </button>
              </div>
            </div>
          ) : (
            <div className="p-2.5 rounded-none bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs flex items-center justify-between gap-2">
              <span className="text-rose-800 dark:text-rose-300 font-medium text-[11px]">
                Xác nhận gỡ ảnh này?
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={isDeletingImage}
                  onClick={onCancelDelete}
                  className="control-compact px-2.5 text-[11px] font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 justify-center"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={isDeletingImage}
                  onClick={onConfirmDelete}
                  className="control-compact px-2.5 text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 flex items-center gap-1"
                >
                  {isDeletingImage ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Đang gỡ...
                    </>
                  ) : (
                    'Gỡ ảnh'
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            onDraggingChange(true);
          }}
          onDragLeave={() => onDraggingChange(false)}
          onDrop={(e) => {
            e.preventDefault();
            onDraggingChange(false);
            if (e.dataTransfer.files?.[0]) onFileSelect(e.dataTransfer.files[0]);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-none p-4 text-center cursor-pointer transition-colors ${
            isDragging
              ? 'border-brand-500 bg-brand-50/50 dark:bg-brand-950/40'
              : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:bg-slate-50 dark:hover:bg-slate-800/70 hover:border-slate-300 dark:hover:border-slate-600'
          }`}
        >
          <div className="flex flex-col items-center justify-center space-y-1.5">
            <div className="w-9 h-9 rounded-none bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 dark:text-slate-500">
              <UploadCloud className="w-5 h-5 text-brand-600 dark:text-brand-400" />
            </div>
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Kéo thả hoặc{' '}
              <span className="text-brand-600 dark:text-brand-400 hover:underline">
                chọn ảnh từ máy
              </span>
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              Định dạng JPG, PNG hoặc WebP · Tối đa 5 MB
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
