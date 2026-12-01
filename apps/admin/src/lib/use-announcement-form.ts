'use client';

import { useCallback, useEffect, useState } from 'react';
import type {
  AdminAnnouncementDto,
  AnnouncementInput,
  AnnouncementKind,
  AnnouncementPlacement,
} from '@sumistore/contracts';
import type { AdminDataProvider } from './admin-data-provider';
import type { useNotifications } from './notifications';

function toLocalDatetimeString(isoString?: string | null): string {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return '';
  const offset = d.getTimezoneOffset();
  const localDate = new Date(d.getTime() - offset * 60000);
  return localDate.toISOString().slice(0, 16);
}

function fromLocalDatetimeString(localString: string): string | null {
  if (!localString.trim()) return null;
  const d = new Date(localString);
  if (isNaN(d.getTime())) return null;
  return d.toISOString();
}

function isAnnouncementConflictError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; statusCode?: unknown };
  return record.code === 'ANNOUNCEMENT_CONFLICT' || record.statusCode === 409;
}

interface UseAnnouncementFormOptions {
  isOpen: boolean;
  initialData?: AdminAnnouncementDto | null;
  dataProvider: AdminDataProvider;
  notifications: ReturnType<typeof useNotifications>;
  onSaved: () => void;
  onClose: () => void;
}

/**
 * Manages announcement drawer form state, validation, draft save, and publish workflow.
 */
export function useAnnouncementForm({
  isOpen,
  initialData,
  dataProvider,
  notifications,
  onSaved,
  onClose,
}: UseAnnouncementFormOptions) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<AnnouncementKind>('INFO');
  const [placements, setPlacements] = useState<AnnouncementPlacement[]>(['BAR', 'CENTER']);
  const [priority, setPriority] = useState<number>(0);
  const [ctaLabel, setCtaLabel] = useState('');
  const [ctaUrl, setCtaUrl] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');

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
      setStartsAt(toLocalDatetimeString(new Date().toISOString()));
      setEndsAt('');
    }
    setErrors({});
    setConflictError(null);
  }, [initialData, isOpen]);

  const togglePlacement = useCallback((p: AnnouncementPlacement) => {
    setPlacements((prev) => {
      if (prev.includes(p)) {
        if (prev.length <= 1) return prev;
        return prev.filter((item) => item !== p);
      }
      return [...prev, p];
    });
  }, []);

  const validateForm = useCallback((): boolean => {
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
      nextErrors.body = 'Nội dung chỉ được chứa chữ viết thông thường (không dùng mã HTML)';
    }

    if (placements.length === 0) {
      nextErrors.placements = 'Phải chọn ít nhất một vị trí hiển thị';
    }

    const cleanCtaLabel = ctaLabel.trim();
    const cleanCtaUrl = ctaUrl.trim();

    if (Boolean(cleanCtaLabel) !== Boolean(cleanCtaUrl)) {
      if (!cleanCtaLabel) nextErrors.ctaLabel = 'Vui lòng nhập tên nút khi có đường dẫn';
      if (!cleanCtaUrl) nextErrors.ctaUrl = 'Vui lòng nhập đường dẫn khi có tên nút';
    } else if (cleanCtaUrl) {
      if (!cleanCtaUrl.startsWith('/') || cleanCtaUrl.startsWith('//')) {
        nextErrors.ctaUrl = 'Đường dẫn phải là trang nội bộ bắt đầu bằng dấu /';
      } else if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(cleanCtaUrl)) {
        nextErrors.ctaUrl = 'Không được dùng liên kết ra trang web khác';
      }
    }

    const startUtc = fromLocalDatetimeString(startsAt);
    const endUtc = fromLocalDatetimeString(endsAt);

    if (startUtc && endUtc && new Date(endUtc).getTime() <= new Date(startUtc).getTime()) {
      nextErrors.endsAt = 'Thời gian kết thúc phải diễn ra sau thời gian bắt đầu';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }, [body, ctaLabel, ctaUrl, endsAt, placements.length, startsAt, title]);

  const buildPayload = useCallback(
    (): AnnouncementInput => ({
      title: title.trim(),
      body: body.trim(),
      kind,
      placements,
      priority: Number(priority) || 0,
      startsAt: fromLocalDatetimeString(startsAt) || new Date().toISOString(),
      endsAt: fromLocalDatetimeString(endsAt),
      ctaLabel: ctaLabel.trim() || null,
      ctaUrl: ctaUrl.trim() || null,
    }),
    [body, ctaLabel, ctaUrl, endsAt, kind, placements, priority, startsAt, title],
  );

  const handleSaveDraft = useCallback(async () => {
    if (!validateForm()) return;

    setIsSubmitting(true);
    setConflictError(null);

    try {
      const payload = buildPayload();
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
    } catch (err: unknown) {
      if (isAnnouncementConflictError(err)) {
        setConflictError(
          'Xung đột phiên bản: Thông báo này đã được cập nhật bởi một phiên làm việc khác. Vui lòng tải lại dữ liệu mới nhất trước khi chỉnh sửa.',
        );
      } else {
        notifications.error(err);
      }
    } finally {
      setIsSubmitting(false);
    }
  }, [buildPayload, dataProvider, initialData, notifications, onClose, onSaved, validateForm]);

  const handlePublishConfirmed = useCallback(async () => {
    setConfirmPublishOpen(false);
    if (!validateForm()) return;

    setIsSubmitting(true);
    setConflictError(null);

    try {
      let targetId = initialData?.id;
      const payload = buildPayload();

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
        notifications.info('Thành công', 'Thông báo đã được phát hành / lên lịch thành công!');
      }

      onSaved();
      onClose();
    } catch (err: unknown) {
      if (isAnnouncementConflictError(err)) {
        setConflictError(
          'Xung đột phiên bản: Thông báo này đã được sửa đổi bởi người khác. Vui lòng làm mới danh sách.',
        );
      } else {
        notifications.error(err);
      }
    } finally {
      setIsSubmitting(false);
    }
  }, [buildPayload, dataProvider, initialData, notifications, onClose, onSaved, validateForm]);

  return {
    title,
    setTitle,
    body,
    setBody,
    kind,
    setKind,
    placements,
    togglePlacement,
    priority,
    setPriority,
    ctaLabel,
    setCtaLabel,
    ctaUrl,
    setCtaUrl,
    startsAt,
    setStartsAt,
    endsAt,
    setEndsAt,
    errors,
    isSubmitting,
    conflictError,
    showPreview,
    setShowPreview,
    confirmPublishOpen,
    setConfirmPublishOpen,
    validateForm,
    handleSaveDraft,
    handlePublishConfirmed,
  };
}
