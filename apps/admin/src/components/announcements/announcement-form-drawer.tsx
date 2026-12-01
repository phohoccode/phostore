'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { X, Eye, Save, Send, AlertTriangle, Copy } from 'lucide-react';
import type { AdminAnnouncementDto } from '@sumistore/contracts';
import { Portal } from '@/components/Portal';
import { StatusBadge } from '@/components/Badge';
import { useAdminDataProvider } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
import { useScrollLock } from '@/lib/scroll-lock';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import { useAnnouncementForm } from '@/lib/use-announcement-form';
import {
  AnnouncementContentSection,
  AnnouncementCtaScheduleSection,
  AnnouncementTargetingSection,
} from './announcement-form-sections';

const AnnouncementPreviewDialog = dynamic(
  () => import('./announcement-preview-dialog').then((m) => m.AnnouncementPreviewDialog),
  { ssr: false },
);

const AdminConfirmDialog = dynamic(
  () => import('@/components/AdminDialog').then((m) => m.AdminConfirmDialog),
  { ssr: false },
);

interface AnnouncementFormDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  initialData?: AdminAnnouncementDto | null;
  onSaved: () => void;
}

export function AnnouncementFormDrawer({
  isOpen,
  onClose,
  initialData,
  onSaved,
}: AnnouncementFormDrawerProps) {
  const dataProvider = useAdminDataProvider();
  const notifications = useNotifications();
  const copy = useAdminClipboard();
  const [copiedId, setCopiedId] = useState(false);

  useScrollLock(isOpen);

  const form = useAnnouncementForm({
    isOpen,
    initialData,
    dataProvider,
    notifications,
    onSaved,
    onClose,
  });

  const handleCopyId = async () => {
    if (initialData?.id && (await copy(initialData.id))) {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  if (!isOpen) return null;

  return (
    <Portal>
      <div
        className="fixed inset-0 z-50 overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label={initialData ? 'Chỉnh sửa thông báo' : 'Tạo thông báo mới'}
      >
        <div
          role="presentation"
          className="absolute inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs dark:backdrop-blur-sm animate-dialog-backdrop cursor-pointer"
          onClick={onClose}
        />

        <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
          <div className="w-full sm:w-screen sm:max-w-lg max-h-[90vh] sm:max-h-full sm:h-full bg-white dark:bg-slate-900 flex flex-col border-t border-slate-200 dark:border-slate-700/80 sm:border-t-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-700/80 rounded-none relative overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
              <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-none mx-auto mb-2.5 sm:hidden shrink-0" />
              <div className="flex items-center justify-between gap-2 w-full">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {initialData ? 'Chỉnh sửa thông báo' : 'Tạo thông báo mới'}
                    </h3>
                    <StatusBadge tone="brand">
                      {initialData ? `Lần sửa #${initialData.revision}` : 'Bản nháp mới'}
                    </StatusBadge>
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {initialData ? (
                      <>
                        <span className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[220px]">
                          {initialData.id}
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyId}
                          title="Sao chép ID thông báo"
                          className="control-icon-compact text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors justify-center"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {copiedId && (
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                            Đã chép!
                          </span>
                        )}
                      </>
                    ) : (
                      <span>Thông báo hiển thị toàn hệ thống tới khách hàng</span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => form.setShowPreview(true)}
                    className="control justify-center gap-1.5 max-sm:w-[var(--control-height)] sm:px-2.5 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 transition-colors"
                    aria-label="Xem trước giao diện"
                  >
                    <Eye className="w-3.5 h-3.5 text-brand-600" />
                    <span className="sm:inline-block hidden">Xem trước</span>
                  </button>

                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Đóng bảng chỉnh sửa"
                    className="control-icon text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all justify-center"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-white dark:bg-slate-900">
              {form.conflictError && (
                <div className="p-3.5 rounded-none bg-rose-50/80 border-l-2 border-rose-500 text-rose-800 text-xs flex gap-2.5 items-start dark:bg-rose-950/60 dark:text-rose-200">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="flex-1 space-y-1">
                    <p className="font-bold">Xung đột phiên bản dữ liệu</p>
                    <p className="leading-relaxed">{form.conflictError}</p>
                  </div>
                </div>
              )}

              <AnnouncementContentSection
                title={form.title}
                setTitle={form.setTitle}
                body={form.body}
                setBody={form.setBody}
                errors={form.errors}
              />

              <AnnouncementTargetingSection
                kind={form.kind}
                setKind={form.setKind}
                placements={form.placements}
                togglePlacement={form.togglePlacement}
                priority={form.priority}
                setPriority={form.setPriority}
                errors={form.errors}
              />

              <AnnouncementCtaScheduleSection
                ctaLabel={form.ctaLabel}
                setCtaLabel={form.setCtaLabel}
                ctaUrl={form.ctaUrl}
                setCtaUrl={form.setCtaUrl}
                startsAt={form.startsAt}
                setStartsAt={form.setStartsAt}
                endsAt={form.endsAt}
                setEndsAt={form.setEndsAt}
                errors={form.errors}
              />
            </div>

            <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={form.isSubmitting}
                className="control px-4 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 transition-colors justify-center"
              >
                Hủy
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void form.handleSaveDraft()}
                  disabled={form.isSubmitting}
                  className="control inline-flex items-center gap-1.5 px-4 border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 transition-colors disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Lưu nháp</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (form.validateForm()) {
                      form.setConfirmPublishOpen(true);
                    }
                  }}
                  disabled={form.isSubmitting}
                  className="control inline-flex items-center gap-1.5 px-4 bg-brand-500 hover:bg-brand-600 text-xs font-semibold text-white transition-colors disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{form.isSubmitting ? 'Đang xuất bản' : 'Xuất bản'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {form.showPreview && (
        <AnnouncementPreviewDialog
          isOpen={form.showPreview}
          onClose={() => form.setShowPreview(false)}
          title={form.title}
          body={form.body}
          kind={form.kind}
          placements={form.placements}
          ctaLabel={form.ctaLabel}
          ctaUrl={form.ctaUrl}
        />
      )}

      {form.confirmPublishOpen && (
        <AdminConfirmDialog
          isOpen={form.confirmPublishOpen}
          onClose={() => form.setConfirmPublishOpen(false)}
          onConfirm={() => void form.handlePublishConfirmed()}
          intent={form.placements.includes('MODAL') ? 'warning' : 'brand'}
          title="Xác nhận phát hành thông báo"
          description="Thông báo sẽ được kích hoạt công khai theo thời gian bắt đầu đã định."
          confirmText="Xác nhận phát hành"
          cancelText="Hủy bỏ"
          isLoading={form.isSubmitting}
        />
      )}
    </Portal>
  );
}
