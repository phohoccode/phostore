'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Eye,
  Save,
  Send,
  AlertTriangle,
  Info,
  Calendar,
  Sparkles,
  AlertCircle,
  ExternalLink,
  FileText,
  Layers,
  Copy,
  Check,
} from 'lucide-react';
import { Portal } from '@/components/Portal';
import { useAdminDataProvider } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
import { useScrollLock } from '@/lib/scroll-lock';
import { useAdminClipboard } from '@/lib/use-admin-clipboard';
import { AnnouncementPreviewDialog } from './announcement-preview-dialog';
import { AdminConfirmDialog } from '@/components/AdminDialog';
import type {
  AdminAnnouncementDto,
  AnnouncementInput,
  AnnouncementKind,
  AnnouncementPlacement,
} from '@sumistore/contracts';

interface AnnouncementFormDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  initialData?: AdminAnnouncementDto | null;
  onSaved: () => void;
}

// Convert ISO string to datetime-local format (YYYY-MM-DDTHH:mm)
function toLocalDatetimeString(isoString?: string | null): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return '';
  const offset = d.getTimezoneOffset();
  const localDate = new Date(d.getTime() - offset * 60000);
  return localDate.toISOString().slice(0, 16);
}

// Convert datetime-local to UTC ISO string
function fromLocalDatetimeString(localString: string): string | null {
  if (!localString.trim()) return null;
  const d = new Date(localString);
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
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

  // Form State
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<AnnouncementKind>('INFO');
  const [placements, setPlacements] = useState<AnnouncementPlacement[]>(['BAR', 'CENTER']);
  const [priority, setPriority] = useState<number>(0);
  const [ctaLabel, setCtaLabel] = useState('');
  const [ctaUrl, setCtaUrl] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');

  // UI / Action State
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !showPreview && !confirmPublishOpen) onClose();
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, showPreview, confirmPublishOpen]);

  // Reset or initialize form
  useEffect(() => {
    if (initialData) {
      setTitle(initialData.title);
      setBody(initialData.body);
      setKind(initialData.kind);
      setPlacements(initialData.placements);
      setPriority(initialData.priority);
      setCtaLabel(initialData.ctaLabel || '');
      setCtaUrl(initialData.ctaUrl || '');
      setStartsAt(toLocalDatetimeString(initialData.startsAt));
      setEndsAt(toLocalDatetimeString(initialData.endsAt));
    } else {
      setTitle('');
      setBody('');
      setKind('INFO');
      setPlacements(['BAR', 'CENTER']);
      setPriority(0);
      setCtaLabel('');
      setCtaUrl('');
      // Default startsAt to now
      setStartsAt(toLocalDatetimeString(new Date().toISOString()));
      setEndsAt('');
    }
    setErrors({});
    setConflictError(null);
  }, [initialData, isOpen]);

  const handleCopyId = async () => {
    if (initialData?.id) {
      if (await copy(initialData.id)) {
        setCopiedId(true);
        setTimeout(() => setCopiedId(false), 2000);
      }
    }
  };

  const togglePlacement = (p: AnnouncementPlacement) => {
    setPlacements((prev) => {
      if (prev.includes(p)) {
        if (prev.length <= 1) return prev; // Must keep at least one
        return prev.filter((item) => item !== p);
      }
      return [...prev, p];
    });
  };

  const validateForm = (): boolean => {
    const nextErrors: Record<string, string> = {};

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      nextErrors.title = 'Vui lòng nhập tiêu đề thông báo';
    } else if (cleanTitle.length > 160) {
      nextErrors.title = 'Tiêu đề không được vượt quá 160 ký tự';
    }

    const cleanBody = body.trim();
    if (!cleanBody) {
      nextErrors.body = 'Vui lòng nhập nội dung thông báo';
    } else if (cleanBody.length > 10000) {
      nextErrors.body = 'Nội dung không được vượt quá 10,000 ký tự';
    } else if (/<\/?[A-Za-z][^>]*>/i.test(cleanBody)) {
      nextErrors.body = 'Nội dung chỉ được chứa văn bản thuần (không chứa thẻ HTML)';
    }

    if (placements.length === 0) {
      nextErrors.placements = 'Phải chọn ít nhất một vị trí hiển thị (Bar, Center hoặc Modal)';
    }

    const cleanCtaLabel = ctaLabel.trim();
    const cleanCtaUrl = ctaUrl.trim();

    if (Boolean(cleanCtaLabel) !== Boolean(cleanCtaUrl)) {
      if (!cleanCtaLabel) nextErrors.ctaLabel = 'Vui lòng nhập nhãn nút khi có đường dẫn CTA';
      if (!cleanCtaUrl) nextErrors.ctaUrl = 'Vui lòng nhập đường dẫn CTA khi có nhãn nút';
    } else if (cleanCtaUrl) {
      if (!cleanCtaUrl.startsWith('/') || cleanCtaUrl.startsWith('//')) {
        nextErrors.ctaUrl = 'Đường dẫn CTA phải là đường dẫn nội bộ bắt đầu bằng /';
      } else if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(cleanCtaUrl)) {
        nextErrors.ctaUrl = 'Không được chứa scheme hoặc liên kết ngoại bộ';
      }
    }

    const startUtc = fromLocalDatetimeString(startsAt);
    const endUtc = fromLocalDatetimeString(endsAt);

    if (startUtc && endUtc && new Date(endUtc).getTime() <= new Date(startUtc).getTime()) {
      nextErrors.endsAt = 'Thời gian kết thúc phải diễn ra sau thời gian bắt đầu';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSaveDraft = async () => {
    if (!validateForm()) return;

    setIsSubmitting(true);
    setConflictError(null);

    try {
      const payload: AnnouncementInput = {
        title: title.trim(),
        body: body.trim(),
        kind,
        placements,
        priority: Number(priority) || 0,
        startsAt: fromLocalDatetimeString(startsAt) || new Date().toISOString(),
        endsAt: fromLocalDatetimeString(endsAt),
        ctaLabel: ctaLabel.trim() || null,
        ctaUrl: ctaUrl.trim() || null,
      };

      if (initialData) {
        await dataProvider.updateAnnouncement(initialData.id, {
          ...payload,
          revision: initialData.revision,
        });
        notifications.info('Thành công', 'Đã cập nhật thông báo thành công');
      } else {
        await dataProvider.createAnnouncement(payload);
        notifications.info('Thành công', 'Đã tạo bản nháp thông báo thành công');
      }

      onSaved();
      onClose();
    } catch (err: any) {
      if (err?.code === 'ANNOUNCEMENT_CONFLICT' || err?.statusCode === 409) {
        setConflictError(
          'Xung đột phiên bản: Thông báo này đã được cập nhật bởi một phiên làm việc khác. Vui lòng tải lại dữ liệu mới nhất trước khi chỉnh sửa.',
        );
      } else {
        notifications.error(err);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePublishConfirmed = async () => {
    setConfirmPublishOpen(false);
    if (!validateForm()) return;

    setIsSubmitting(true);
    setConflictError(null);

    try {
      let targetId = initialData?.id;

      const payload: AnnouncementInput = {
        title: title.trim(),
        body: body.trim(),
        kind,
        placements,
        priority: Number(priority) || 0,
        startsAt: fromLocalDatetimeString(startsAt) || new Date().toISOString(),
        endsAt: fromLocalDatetimeString(endsAt),
        ctaLabel: ctaLabel.trim() || null,
        ctaUrl: ctaUrl.trim() || null,
      };

      if (initialData) {
        await dataProvider.updateAnnouncement(initialData.id, {
          ...payload,
          revision: initialData.revision,
        });
      } else {
        const created = await dataProvider.createAnnouncement(payload);
        targetId = created.id;
      }

      if (targetId) {
        await dataProvider.publishAnnouncement(targetId);
        notifications.info(
          'Thành công',
          'Thông báo đã được phát hành / lên lịch thành công!',
        );
      }

      onSaved();
      onClose();
    } catch (err: any) {
      if (err?.code === 'ANNOUNCEMENT_CONFLICT' || err?.statusCode === 409) {
        setConflictError(
          'Xung đột phiên bản: Thông báo này đã được sửa đổi bởi người khác. Vui lòng làm mới danh sách.',
        );
      } else {
        notifications.error(err);
      }
    } finally {
      setIsSubmitting(false);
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
        {/* Backdrop */}
        <div
          role="presentation"
          className="absolute inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs dark:backdrop-blur-sm animate-dialog-backdrop cursor-pointer"
          onClick={onClose}
        />

        <div className="fixed inset-x-0 bottom-0 sm:inset-y-0 sm:right-0 sm:left-auto max-w-full flex flex-col justify-end sm:justify-start sm:flex-row sm:pl-6 sm:pl-10 animate-drawer-responsive">
          <div className="w-full sm:w-screen sm:max-w-lg max-h-[90vh] sm:max-h-full sm:h-full bg-white dark:bg-slate-900 shadow-2xl dark:shadow-[-20px_0_50px_rgba(0,0,0,0.85)] flex flex-col border-t border-slate-200 dark:border-slate-700/80 sm:border-t-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-700/80 dark:ring-1 dark:ring-white/10 rounded-t-2xl sm:rounded-none relative overflow-hidden">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col bg-slate-50/70 dark:bg-slate-800/40 shrink-0">
              {/* Mobile Drag Handle Indicator */}
              <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-2.5 sm:hidden shrink-0" />
              <div className="flex items-center justify-between w-full">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {initialData ? 'Chỉnh sửa thông báo' : 'Tạo thông báo mới'}
                    </h3>
                    <span className="inline-flex whitespace-nowrap shrink-0 items-center gap-1 text-[11px] font-medium text-brand-800 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/40 border border-brand-200 dark:border-brand-800 px-2 py-0.5 rounded-full">
                      {initialData ? `Phiên bản v${initialData.revision}` : 'Bản nháp mới'}
                    </span>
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
                          className="p-0.5 rounded text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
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

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowPreview(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 shadow-2xs transition-colors"
                    title="Xem trước giao diện"
                  >
                    <Eye className="w-3.5 h-3.5 text-brand-600" />
                    <span className='sm:inline-block hidden'>Xem trước</span>
                  </button>

                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Đóng bảng chỉnh sửa"
                    className="p-1.5 rounded-xl text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all hover:scale-105 active:scale-95"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/50 dark:bg-slate-950/20">
              {/* Conflict Error Notice */}
              {conflictError && (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex gap-2.5 items-start dark:bg-rose-950/60 dark:border-rose-800 dark:text-rose-200 shadow-xs">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="flex-1 space-y-1">
                    <p className="font-bold">Xung đột phiên bản dữ liệu</p>
                    <p className="leading-relaxed">{conflictError}</p>
                  </div>
                </div>
              )}

              {/* CARD 1: THÔNG TIN NỘI DUNG */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 space-y-3.5 bg-white dark:bg-slate-800/50 shadow-xs">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  Thông tin nội dung
                </h4>

                {/* Tiêu đề */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="announcement-title"
                      className="text-xs font-bold text-slate-700 dark:text-slate-300"
                    >
                      Tiêu đề thông báo <span className="text-rose-500">*</span>
                    </label>
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {title.length}/160
                    </span>
                  </div>
                  <input
                    id="announcement-title"
                    type="text"
                    value={title}
                    maxLength={160}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="VD: Lịch bảo trì hệ thống thanh toán VietQR"
                    className={`w-full h-9 px-3 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:bg-white focus:outline-none focus:ring-2 transition-all ${
                      errors.title
                        ? 'border-rose-400 focus:ring-rose-400/20'
                        : 'border-slate-200 dark:border-slate-700 focus:border-brand-500 focus:ring-brand-500/20'
                    }`}
                  />
                  {errors.title && (
                    <p className="text-[11px] text-rose-600 font-medium">{errors.title}</p>
                  )}
                </div>

                {/* Nội dung chi tiết */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="announcement-body"
                      className="text-xs font-bold text-slate-700 dark:text-slate-300"
                    >
                      Nội dung chi tiết (Hỗ trợ Markdown) <span className="text-rose-500">*</span>
                    </label>
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {body.length}/10000
                    </span>
                  </div>
                  <textarea
                    id="announcement-body"
                    value={body}
                    rows={4}
                    maxLength={10000}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="Nhập nội dung đầy đủ của thông báo. Hỗ trợ cú pháp Markdown (# tiêu đề, - gạch đầu dòng, **in đậm**, [liên kết](url)...)"
                    className={`w-full p-3 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:bg-white focus:outline-none focus:ring-2 transition-all leading-relaxed ${
                      errors.body
                        ? 'border-rose-400 focus:ring-rose-400/20'
                        : 'border-slate-200 dark:border-slate-700 focus:border-brand-500 focus:ring-brand-500/20'
                    }`}
                  />
                  {errors.body && (
                    <p className="text-[11px] text-rose-600 font-medium">{errors.body}</p>
                  )}
                </div>
              </div>

              {/* CARD 2: PHÂN LOẠI & VỊ TRÍ HIỂN THỊ */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 space-y-3.5 bg-white dark:bg-slate-800/50 shadow-xs">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  Phân loại & Vị trí phát hành
                </h4>

                {/* Phân loại Kind */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Phân loại thông báo <span className="text-rose-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { kind: 'INFO', label: 'Thông tin chung', icon: Info, color: 'text-sky-600' },
                        {
                          kind: 'PROMOTION',
                          label: 'Khuyến mại / Ưu đãi',
                          icon: Sparkles,
                          color: 'text-emerald-600',
                        },
                        {
                          kind: 'MAINTENANCE',
                          label: 'Bảo trì hệ thống',
                          icon: AlertTriangle,
                          color: 'text-amber-600',
                        },
                        {
                          kind: 'IMPORTANT',
                          label: 'Quan trọng / Khẩn cấp',
                          icon: AlertCircle,
                          color: 'text-rose-600',
                        },
                      ] as const
                    ).map((item) => {
                      const ItemIcon = item.icon;
                      const isSelected = kind === item.kind;
                      return (
                        <button
                          key={item.kind}
                          type="button"
                          onClick={() => setKind(item.kind)}
                          className={`flex items-center gap-2 p-2.5 rounded-xl border text-left text-xs font-semibold transition-all ${
                            isSelected
                              ? 'bg-brand-50 dark:bg-brand-950/40 border-brand-500 text-brand-900 dark:text-brand-200 shadow-2xs'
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

                {/* Vị trí hiển thị Placements */}
                <div className="space-y-1.5 pt-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Vị trí hiển thị <span className="text-rose-500">*</span>
                  </label>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Chọn một hoặc nhiều vị trí hiển thị tới khách hàng.
                  </p>
                  <div className="grid sm:grid-cols-3 grid-cols-1 gap-2 pt-1">
                    {(
                      [
                        { p: 'BAR', label: 'Thanh Bar nổi bật', desc: 'Đầu trang web' },
                        { p: 'CENTER', label: 'Trung tâm thông báo', desc: 'Chuông & danh sách' },
                        { p: 'MODAL', label: 'Hộp thoại Popup', desc: 'Tự động mở 1 lần' },
                      ] as const
                    ).map((item) => {
                      const isChecked = placements.includes(item.p);
                      return (
                        <button
                          key={item.p}
                          type="button"
                          onClick={() => togglePlacement(item.p)}
                          className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between ${
                            isChecked
                              ? 'bg-brand-50/60 dark:bg-brand-950/40 border-brand-500 text-brand-900 dark:text-brand-200 shadow-2xs'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold">{item.label}</span>
                              <span
                                className={`w-3.5 h-3.5 flex-shrink-0 rounded flex items-center justify-center border text-[10px] ${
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

                {/* Độ ưu tiên Priority */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="announcement-priority"
                      className="text-xs font-bold text-slate-700 dark:text-slate-300"
                    >
                      Độ ưu tiên sắp xếp (Priority)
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
                    className="w-full h-9 px-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:bg-white focus:border-brand-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* CARD 3: ĐIỀU HƯỚNG & HÀNH ĐỘNG (CTA) */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 space-y-3 bg-white dark:bg-slate-800/50 shadow-xs">
                <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                  <ExternalLink className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  Nút hành động (CTA Button) — Tùy chọn
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <label
                      htmlFor="announcement-cta-label"
                      className="text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Nhãn nút (Label)
                    </label>
                    <input
                      id="announcement-cta-label"
                      type="text"
                      value={ctaLabel}
                      maxLength={80}
                      onChange={(e) => setCtaLabel(e.target.value)}
                      placeholder="VD: Xem sản phẩm"
                      className="w-full h-8 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:bg-white focus:border-brand-500 focus:outline-none"
                    />
                    {errors.ctaLabel && (
                      <p className="text-[10px] text-rose-600">{errors.ctaLabel}</p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="announcement-cta-url"
                      className="text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      Đường dẫn nội bộ (URL)
                    </label>
                    <input
                      id="announcement-cta-url"
                      type="text"
                      value={ctaUrl}
                      onChange={(e) => setCtaUrl(e.target.value)}
                      placeholder="VD: /products hoặc /policies/warranty"
                      className="w-full h-8 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 font-mono focus:bg-white focus:border-brand-500 focus:outline-none"
                    />
                    {errors.ctaUrl && <p className="text-[10px] text-rose-600">{errors.ctaUrl}</p>}
                  </div>
                </div>
              </div>

              {/* CARD 4: LỊCH TRÌNH HIỂN THỊ */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 space-y-3 bg-white dark:bg-slate-800/50 shadow-xs">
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
                      className="w-full h-8 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:bg-white focus:border-brand-500 focus:outline-none"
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
                      className="w-full h-8 px-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:bg-white focus:border-brand-500 focus:outline-none"
                    />
                    {errors.endsAt && (
                      <p className="text-[10px] text-rose-600">{errors.endsAt}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 transition-colors"
              >
                Hủy
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 shadow-2xs transition-colors disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Lưu nháp</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (validateForm()) {
                      setConfirmPublishOpen(true);
                    }
                  }}
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-xs font-semibold text-white shadow-xs transition-colors active:scale-95 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Xuất bản / Lên lịch</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Visual Preview Dialog */}
      <AnnouncementPreviewDialog
        isOpen={showPreview}
        onClose={() => setShowPreview(false)}
        title={title}
        body={body}
        kind={kind}
        placements={placements}
        ctaLabel={ctaLabel}
        ctaUrl={ctaUrl}
      />

      {/* Confirm Publish Dialog with smooth modal animation */}
      <AdminConfirmDialog
        isOpen={confirmPublishOpen}
        onClose={() => setConfirmPublishOpen(false)}
        onConfirm={handlePublishConfirmed}
        intent={placements.includes('MODAL') ? 'warning' : 'brand'}
        title="Xác nhận phát hành thông báo"
        description="Thông báo sẽ được kích hoạt công khai theo thời gian bắt đầu đã định."
        confirmText="Xác nhận phát hành"
        cancelText="Hủy bỏ"
        isLoading={isSubmitting}
        details={
          placements.includes('MODAL') ? (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1.5 dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-200">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Chú ý: Vị trí Hộp thoại (Modal Popup)</span>
              </div>
              <p className="leading-relaxed">
                Hộp thoại sẽ tự động mở lên màn hình đối với toàn bộ khách hàng truy cập website
                chưa xem phiên bản này.
              </p>
            </div>
          ) : undefined
        }
      />
    </Portal>
  );
}
