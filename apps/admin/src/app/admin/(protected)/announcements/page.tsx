'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import {
  Megaphone,
  Search,
  RefreshCw,
  Plus,
  Eye,
  Edit,
  Send,
  Archive,
  AlertTriangle,
  Info,
  Sparkles,
  AlertCircle,
  Calendar,
  Check,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { TablePagination } from '@/components/TablePagination';
import { useAdminAuth, useAdminDataProvider } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notifications';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { formatShortDateTimeVi } from '@/lib/formatters';

const AnnouncementFormDrawer = dynamic(
  () =>
    import('@/components/announcements/announcement-form-drawer').then(
      (m) => m.AnnouncementFormDrawer,
    ),
  { ssr: false },
);

const AnnouncementPreviewDialog = dynamic(
  () =>
    import('@/components/announcements/announcement-preview-dialog').then(
      (m) => m.AnnouncementPreviewDialog,
    ),
  { ssr: false },
);

const AdminConfirmDialog = dynamic(
  () => import('@/components/AdminDialog').then((m) => m.AdminConfirmDialog),
  { ssr: false },
);
import type {
  AdminAnnouncementDto,
  AnnouncementComputedState,
  AnnouncementKind,
  AnnouncementPlacement,
} from '@sumistore/contracts';
import { StatusBadge, inferBadgeToneFromClasses, CategoryBadge } from '@/components/Badge';
import { AnnouncementsAdminTableSkeleton } from '@/components/LoadingSkeleton';

const COMPUTED_STATE_BADGES: Record<
  AnnouncementComputedState,
  { label: string; className: string }
> = {
  DRAFT: {
    label: 'Bản nháp',
    className:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  PUBLISHED: {
    label: 'Đã phát hành',
    className:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  },
  SCHEDULED: {
    label: 'Đã lên lịch',
    className:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  },
  ACTIVE: {
    label: 'Đang hiển thị',
    className:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  },
  EXPIRED: {
    label: 'Đã hết hạn',
    className:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  },
  ARCHIVED: {
    label: 'Đã ẩn',
    className:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
};

const PLACEMENT_LABELS: Record<'BAR' | 'CENTER' | 'MODAL', string> = {
  BAR: 'Thanh thông báo',
  CENTER: 'Trung tâm',
  MODAL: 'Hộp thoại',
};

const KIND_BADGES: Record<
  AnnouncementKind,
  { label: string; className: string; icon: React.ComponentType<{ className?: string }> }
> = {
  INFO: {
    label: 'Thông tin',
    className: 'bg-sky-50 text-sky-700 border-sky-200',
    icon: Info,
  },
  PROMOTION: {
    label: 'Ưu đãi',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: Sparkles,
  },
  MAINTENANCE: {
    label: 'Bảo trì',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: AlertTriangle,
  },
  IMPORTANT: {
    label: 'Quan trọng',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
    icon: AlertCircle,
  },
};

export default function AnnouncementsAdminPage() {
  const { handleAuthError } = useAdminAuth();
  const dataProvider = useAdminDataProvider();
  const notifications = useNotifications();

  // Filters & Pagination State
  const [items, setItems] = useState<AdminAnnouncementDto[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [page, setPage] = useState(1);
  const limit = 20;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [kindFilter, setKindFilter] = useState<string>('ALL');
  const [placementFilter, setPlacementFilter] = useState<string>('ALL');
  const debouncedSearch = useDebouncedValue(search);

  // Loading & Error States
  const [isLoading, setIsLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Drawer & Dialog States
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<AdminAnnouncementDto | null>(null);

  const [previewItem, setPreviewItem] = useState<AdminAnnouncementDto | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<AdminAnnouncementDto | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);

  const listRequestRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  const fetchAnnouncements = useCallback(
    async (signal?: AbortSignal) => {
      const currentRequestId = ++requestIdRef.current;
      listRequestRef.current?.abort();
      const controller = new AbortController();
      listRequestRef.current = controller;
      const requestSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal;

      setIsFetching(true);
      setError(null);

      try {
        const res = await dataProvider.getAnnouncements(
          {
            page,
            limit,
            search: debouncedSearch.trim() || undefined,
            status: statusFilter === 'ALL' ? undefined : statusFilter,
            kind: kindFilter === 'ALL' ? undefined : kindFilter,
            placement: placementFilter === 'ALL' ? undefined : placementFilter,
          },
          { signal: requestSignal },
        );

        if (requestSignal.aborted || currentRequestId !== requestIdRef.current) return;

        setItems(res.items);
        setTotalCount(res.total);
      } catch (err: any) {
        if (requestSignal.aborted || currentRequestId !== requestIdRef.current) return;
        if (err?.name === 'AbortError') return;
        if (err?.statusCode === 401) {
          handleAuthError(err);
          return;
        }
        setError(err?.message || 'Không thể tải danh sách thông báo');
      } finally {
        if (currentRequestId === requestIdRef.current) {
          setIsFetching(false);
          setIsLoading(false);
        }
      }
    },
    [
      dataProvider,
      page,
      limit,
      debouncedSearch,
      statusFilter,
      kindFilter,
      placementFilter,
      handleAuthError,
    ],
  );

  useEffect(() => {
    void fetchAnnouncements();
  }, [fetchAnnouncements]);

  const handleArchive = async () => {
    if (!archiveTarget) return;
    setIsArchiving(true);
    try {
      await dataProvider.archiveAnnouncement(archiveTarget.id);
      notifications.info('Thành công', 'Đã ẩn thông báo thành công');
      setArchiveTarget(null);
      void fetchAnnouncements();
    } catch (err: any) {
      notifications.error(err);
    } finally {
      setIsArchiving(false);
    }
  };

  const handlePublishDirect = async (item: AdminAnnouncementDto) => {
    try {
      await dataProvider.publishAnnouncement(item.id);
      notifications.info('Thành công', 'Đã phát hành / lên lịch thông báo thành công');
      void fetchAnnouncements();
    } catch (err: any) {
      notifications.error(err);
    }
  };

  return (
    <AdminShell
      title="Thông báo"
      subtitle="Hệ thống thông báo toàn trang cho khách hàng"
      isLoading={isLoading}
    >
      <div className="space-y-5">
        <PageHeader
          title="Thông báo"
          subtitle="Quản trị thông báo hiển thị trên website: Thanh thông báo, Trung tâm thông báo và Hộp thoại"
          badge={totalCount > 0 ? `${totalCount} thông báo` : undefined}
          actions={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void fetchAnnouncements()}
                disabled={isLoading || isFetching}
                className="control inline-flex items-center gap-1.5 px-3 border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-slate-500 ${isFetching ? 'animate-spin' : ''}`}
                />
                <span>Làm mới</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setDrawerOpen(true);
                }}
                className="control inline-flex items-center gap-1.5 px-3.5 bg-brand-500 hover:bg-brand-600 text-xs font-semibold text-white transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Tạo thông báo mới</span>
              </button>
            </div>
          }
        />

        {/* Search & Filter Toolbar (Inline Toolbar) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[240px] max-w-sm flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm theo tiêu đề hoặc nội dung..."
              className="form-field w-full pl-9 pr-3 bg-white/80 border border-slate-200/80 text-xs text-slate-900 placeholder:text-slate-400 transition-all dark:bg-slate-900/80 dark:border-slate-800 dark:text-slate-100 shadow-none"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Status Filter */}
            <select
              value={statusFilter}
              aria-label="Lọc theo trạng thái"
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="form-field bg-white/80 border border-slate-200/80 px-2.5 text-xs text-slate-700 font-medium transition-colors cursor-pointer dark:bg-slate-900/80 dark:border-slate-800 dark:text-slate-200 shadow-none"
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="DRAFT">Bản nháp</option>
              <option value="PUBLISHED">Đã phát hành</option>
              <option value="ARCHIVED">Đã ẩn</option>
            </select>

            {/* Kind Filter */}
            <select
              value={kindFilter}
              aria-label="Lọc theo phân loại"
              onChange={(e) => {
                setKindFilter(e.target.value);
                setPage(1);
              }}
              className="form-field bg-white/80 border border-slate-200/80 px-2.5 text-xs text-slate-700 font-medium transition-colors cursor-pointer dark:bg-slate-900/80 dark:border-slate-800 dark:text-slate-200 shadow-none"
            >
              <option value="ALL">Tất cả phân loại</option>
              <option value="INFO">Thông tin</option>
              <option value="PROMOTION">Ưu đãi</option>
              <option value="MAINTENANCE">Bảo trì</option>
              <option value="IMPORTANT">Quan trọng</option>
            </select>

            {/* Placement Filter */}
            <select
              value={placementFilter}
              aria-label="Lọc theo vị trí"
              onChange={(e) => {
                setPlacementFilter(e.target.value);
                setPage(1);
              }}
              className="form-field bg-slate-50 border border-slate-200 px-2.5 text-xs text-slate-700 font-medium transition-colors cursor-pointer dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
            >
              <option value="ALL">Tất cả vị trí</option>
              <option value="BAR">{PLACEMENT_LABELS.BAR}</option>
              <option value="CENTER">{PLACEMENT_LABELS.CENTER}</option>
              <option value="MODAL">{PLACEMENT_LABELS.MODAL}</option>
            </select>

            <span className="text-xs text-slate-500 font-medium dark:text-slate-400 ml-1">
              {isLoading || isFetching ? (
                <span className="inline-block w-16 h-3.5 bg-slate-200 dark:bg-slate-800 animate-pulse rounded-none" />
              ) : (
                <>
                  Tìm thấy{' '}
                  <strong className="text-slate-800 dark:text-slate-200 tabular-nums">
                    {totalCount}
                  </strong>{' '}
                  thông báo
                </>
              )}
            </span>
          </div>
        </div>

        {/* Content Section */}
        {isLoading || isFetching ? (
          <AnnouncementsAdminTableSkeleton rows={8} />
        ) : error ? (
          <ErrorState
            title="Không thể tải danh sách thông báo"
            description={error}
            onRetry={() => void fetchAnnouncements()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            title="Chưa có thông báo nào"
            description="Hãy tạo thông báo đầu tiên để truyền tải thông tin vận hành, khuyến mại hoặc bảo trì đến khách hàng."
            actionText="Tạo thông báo mới"
            onAction={() => {
              setEditingItem(null);
              setDrawerOpen(true);
            }}
          />
        ) : (
          <div className="space-y-4">
            {/* Desktop Table View */}
            <div className="hidden md:block bg-white/70 dark:bg-slate-900/70 rounded-none border border-slate-200/70 dark:border-slate-800 shadow-none overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="px-4 py-3">Tiêu đề & Nội dung</th>
                      <th className="px-4 py-3">Phân loại</th>
                      <th className="px-4 py-3">Vị trí</th>
                      <th className="px-4 py-3">Trạng thái</th>
                      <th className="px-4 py-3">Độ ưu tiên</th>
                      <th className="px-4 py-3">Lịch trình hiển thị</th>
                      <th className="px-4 py-3">Phiên bản</th>
                      <th className="px-4 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {items.map((item) => {
                      const stateMeta =
                        COMPUTED_STATE_BADGES[item.computedState] || COMPUTED_STATE_BADGES.DRAFT;
                      const kindMeta = KIND_BADGES[item.kind] || KIND_BADGES.INFO;
                      const KindIcon = kindMeta.icon;

                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                        >
                          {/* Tiêu đề & Tóm tắt */}
                          <td className="px-4 py-3.5 max-w-xs">
                            <div className="space-y-1">
                              <span className="font-bold text-slate-900 dark:text-slate-100 line-clamp-1">
                                {item.title}
                              </span>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                                {item.body}
                              </p>
                              {item.ctaLabel && (
                                <span className="inline-block text-[10px] text-brand-600 dark:text-brand-400 font-medium">
                                  Nút: {item.ctaLabel} ({item.ctaUrl})
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Phân loại */}
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <StatusBadge
                              tone={inferBadgeToneFromClasses(kindMeta.className)}
                              icon={<KindIcon className="w-3 h-3" />}
                              className="uppercase tracking-wider"
                            >
                              {kindMeta.label}
                            </StatusBadge>
                          </td>

                          {/* Vị trí Placements */}
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-1 flex-wrap">
                              {item.placements.map((p) => (
                                <CategoryBadge
                                  key={p}
                                  label={PLACEMENT_LABELS[p] ?? p}
                                  maxWidthClass="max-w-full"
                                  className="text-[10px]"
                                />
                              ))}
                            </div>
                          </td>

                          {/* Trạng thái computedState */}
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <StatusBadge tone={inferBadgeToneFromClasses(stateMeta.className)}>
                              {stateMeta.label}
                            </StatusBadge>
                          </td>

                          {/* Priority */}
                          <td className="px-4 py-3.5 whitespace-nowrap font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {item.priority}
                          </td>

                          {/* StartsAt & EndsAt */}
                          <td className="px-4 py-3.5 whitespace-nowrap text-[11px] text-slate-500 space-y-0.5">
                            <div>
                              <span className="text-slate-400">Từ:</span>{' '}
                              <span className="text-slate-700 dark:text-slate-300 font-medium">
                                {formatShortDateTimeVi(item.startsAt)}
                              </span>
                            </div>
                            {item.endsAt && (
                              <div>
                                <span className="text-slate-400">Đến:</span>{' '}
                                <span className="text-slate-700 dark:text-slate-300 font-medium">
                                  {formatShortDateTimeVi(item.endsAt)}
                                </span>
                              </div>
                            )}
                          </td>

                          {/* Revision */}
                          <td className="px-4 py-3.5 whitespace-nowrap text-slate-500 text-[11px]">
                            <span className="font-mono text-slate-700 dark:text-slate-300 font-bold">
                              v{item.revision}
                            </span>
                          </td>

                          {/* Actions */}
                          <td className="px-4 py-3.5 whitespace-nowrap text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {/* Preview */}
                              <button
                                type="button"
                                onClick={() => setPreviewItem(item)}
                                title="Xem trước giao diện"
                                className="control-icon-compact border border-slate-200 dark:border-slate-700 text-slate-600 hover:text-slate-900 hover:bg-slate-50 dark:text-slate-400 dark:hover:text-slate-200 transition-colors justify-center"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>

                              {/* Edit */}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingItem(item);
                                  setDrawerOpen(true);
                                }}
                                title="Chỉnh sửa thông báo"
                                className="control-icon-compact border border-slate-200 dark:border-slate-700 text-slate-600 hover:text-slate-900 hover:bg-slate-50 dark:text-slate-400 dark:hover:text-slate-200 transition-colors justify-center"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </button>

                              {/* Publish / Schedule (if DRAFT or SCHEDULED) */}
                              {item.status === 'DRAFT' && (
                                <button
                                  type="button"
                                  onClick={() => handlePublishDirect(item)}
                                  title="Xuất bản ngay"
                                  className="control-icon-compact bg-brand-50 border border-brand-200 text-brand-700 hover:bg-brand-100 transition-colors justify-center"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {/* Archive (if ACTIVE) */}
                              {item.status === 'PUBLISHED' && item.computedState === 'ACTIVE' && (
                                <button
                                  type="button"
                                  onClick={() => setArchiveTarget(item)}
                                  title="Ẩn thông báo"
                                  className="control-icon-compact border border-slate-200 text-rose-600 hover:bg-rose-50 transition-colors justify-center"
                                >
                                  <Archive className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Desktop Pagination */}
              {totalCount > limit && (
                <div className="p-3 border-t border-slate-100 dark:border-slate-800">
                  <TablePagination
                    page={page}
                    totalPages={Math.ceil(totalCount / limit)}
                    totalCount={totalCount}
                    onPageChange={setPage}
                    variant="attached"
                  />
                </div>
              )}
            </div>

            {/* Mobile Card View */}
            <div className="md:hidden space-y-3">
              {items.map((item) => {
                const stateMeta =
                  COMPUTED_STATE_BADGES[item.computedState] || COMPUTED_STATE_BADGES.DRAFT;
                const kindMeta = KIND_BADGES[item.kind] || KIND_BADGES.INFO;
                const KindIcon = kindMeta.icon;

                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-none border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 shadow-none space-y-3"
                  >
                    {/* Header: Kind + Placements + Status */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <StatusBadge
                          tone={inferBadgeToneFromClasses(kindMeta.className)}
                          icon={<KindIcon className="w-3 h-3" />}
                          className="uppercase tracking-wider"
                        >
                          {kindMeta.label}
                        </StatusBadge>

                        {item.placements.map((p) => (
                          <CategoryBadge
                            key={p}
                            label={PLACEMENT_LABELS[p] ?? p}
                            maxWidthClass="max-w-full"
                            className="text-[10px]"
                          />
                        ))}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-slate-400 dark:text-slate-500 text-[10px]">
                          #{item.revision}
                        </span>
                        <StatusBadge tone={inferBadgeToneFromClasses(stateMeta.className)}>
                          {stateMeta.label}
                        </StatusBadge>
                      </div>
                    </div>

                    {/* Title & Body */}
                    <div className="space-y-1">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug">
                        {item.title}
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-3 leading-relaxed">
                        {item.body}
                      </p>
                      {item.ctaLabel && (
                        <div className="pt-0.5">
                          <span className="inline-flex items-center gap-1 h-5 max-w-full truncate text-[11px] text-brand-600 dark:text-brand-400 font-medium leading-none bg-brand-50/60 dark:bg-brand-950/40 px-2 rounded-none border border-brand-200/50 dark:border-brand-900/50">
                            <span>Nút: {item.ctaLabel}</span>
                            {item.ctaUrl && <span className="text-slate-400">({item.ctaUrl})</span>}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Schedule & Priority Metadata */}
                    <div className="grid grid-cols-2 gap-2 text-[11px] border-y border-slate-100 dark:border-slate-800/80 py-2.5">
                      <div>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 block uppercase font-medium">
                          Lịch hiển thị
                        </span>
                        <span className="text-slate-700 dark:text-slate-300 font-medium">
                          Từ {formatShortDateTimeVi(item.startsAt)}
                        </span>
                        {item.endsAt && (
                          <span className="text-slate-500 dark:text-slate-400 block text-[10px]">
                            Đến {formatShortDateTimeVi(item.endsAt)}
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 block uppercase font-medium">
                          Độ ưu tiên
                        </span>
                        <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300 font-semibold">
                          Mức {item.priority}
                        </span>
                      </div>
                    </div>

                    {/* Actions Toolbar */}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="control flex-1 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Xem trước</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingItem(item);
                          setDrawerOpen(true);
                        }}
                        className="control flex-1 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/60 hover:bg-brand-100 transition-colors border border-brand-200/50 dark:border-brand-900/50"
                      >
                        <Edit className="w-3.5 h-3.5" />
                        <span>Sửa</span>
                      </button>

                      {item.status === 'DRAFT' && (
                        <button
                          type="button"
                          onClick={() => handlePublishDirect(item)}
                          title="Xuất bản ngay"
                          className="control inline-flex items-center justify-center gap-1 px-3 text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 hover:bg-emerald-100 transition-colors"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Đăng</span>
                        </button>
                      )}

                      {item.status === 'PUBLISHED' && item.computedState === 'ACTIVE' && (
                        <button
                          type="button"
                          onClick={() => setArchiveTarget(item)}
                          title="Ẩn thông báo"
                          className="control inline-flex items-center justify-center gap-1 px-3 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 border border-rose-200/60 hover:bg-rose-100 transition-colors"
                        >
                          <Archive className="w-3.5 h-3.5" />
                          <span>Ẩn</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Mobile Pagination */}
            {totalCount > limit && (
              <div className="md:hidden">
                <TablePagination
                  page={page}
                  totalPages={Math.ceil(totalCount / limit)}
                  totalCount={totalCount}
                  onPageChange={setPage}
                  variant="standalone"
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Creation / Edit Drawer */}
      {drawerOpen && (
        <AnnouncementFormDrawer
          isOpen={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          initialData={editingItem}
          onSaved={() => void fetchAnnouncements()}
        />
      )}

      {/* Visual Preview Modal */}
      {previewItem && (
        <AnnouncementPreviewDialog
          isOpen={Boolean(previewItem)}
          onClose={() => setPreviewItem(null)}
          title={previewItem.title}
          body={previewItem.body}
          kind={previewItem.kind}
          placements={previewItem.placements}
          ctaLabel={previewItem.ctaLabel}
          ctaUrl={previewItem.ctaUrl}
        />
      )}

      {/* Confirm Archive Dialog with smooth animation and modal backdrop */}
      {archiveTarget && (
        <AdminConfirmDialog
          isOpen={Boolean(archiveTarget)}
          onClose={() => setArchiveTarget(null)}
          onConfirm={handleArchive}
          intent="danger"
          title="Ẩn thông báo khỏi Website?"
          description="Thông báo sẽ không còn xuất hiện trên Website của khách hàng nữa."
          confirmText="Xác nhận ẩn"
          cancelText="Hủy bỏ"
          isLoading={isArchiving}
          details={
            <p className="text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 p-3 rounded-none border border-slate-100 dark:border-slate-700/60">
              <strong>Tiêu đề:</strong> {archiveTarget.title}
            </p>
          }
        />
      )}
    </AdminShell>
  );
}
