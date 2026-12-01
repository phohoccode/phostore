'use client';

import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Edit,
  Eye,
  Info,
  Search,
  Send,
  Sparkles,
} from 'lucide-react';
import type {
  AdminAnnouncementDto,
  AnnouncementComputedState,
  AnnouncementKind,
} from '@sumistore/contracts';
import { CategoryBadge, StatusBadge, inferBadgeToneFromClasses } from '@/components/Badge';
import { TablePagination } from '@/components/TablePagination';
import { formatShortDateTimeVi } from '@/lib/formatters';

export const COMPUTED_STATE_BADGES: Record<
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

export const PLACEMENT_LABELS: Record<'BAR' | 'CENTER' | 'MODAL', string> = {
  BAR: 'Thanh thông báo',
  CENTER: 'Trung tâm',
  MODAL: 'Hộp thoại',
};

export const KIND_BADGES: Record<
  AnnouncementKind,
  { label: string; className: string; icon: React.ComponentType<{ className?: string }> }
> = {
  INFO: { label: 'Thông tin', className: 'bg-sky-50 text-sky-700 border-sky-200', icon: Info },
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

export function AnnouncementsFilterToolbar({
  search,
  statusFilter,
  kindFilter,
  placementFilter,
  totalCount,
  isBusy,
  onSearchChange,
  onStatusChange,
  onKindChange,
  onPlacementChange,
}: {
  search: string;
  statusFilter: string;
  kindFilter: string;
  placementFilter: string;
  totalCount: number;
  isBusy: boolean;
  onSearchChange: (val: string) => void;
  onStatusChange: (val: string) => void;
  onKindChange: (val: string) => void;
  onPlacementChange: (val: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="relative min-w-[240px] max-w-sm flex-1">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Tìm theo tiêu đề hoặc nội dung..."
          className="form-field w-full pl-9 pr-3 bg-white/80 border border-slate-200/80 text-xs text-slate-900 placeholder:text-slate-400 transition-all dark:bg-slate-900/80 dark:border-slate-800 dark:text-slate-100 shadow-none"
        />
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <select
          value={statusFilter}
          aria-label="Lọc theo trạng thái"
          onChange={(e) => onStatusChange(e.target.value)}
          className="form-field bg-white/80 border border-slate-200/80 px-2.5 text-xs text-slate-700 font-medium transition-colors cursor-pointer dark:bg-slate-900/80 dark:border-slate-800 dark:text-slate-200 shadow-none"
        >
          <option value="ALL">Tất cả trạng thái</option>
          <option value="DRAFT">Bản nháp</option>
          <option value="PUBLISHED">Đã phát hành</option>
          <option value="ARCHIVED">Đã ẩn</option>
        </select>

        <select
          value={kindFilter}
          aria-label="Lọc theo phân loại"
          onChange={(e) => onKindChange(e.target.value)}
          className="form-field bg-white/80 border border-slate-200/80 px-2.5 text-xs text-slate-700 font-medium transition-colors cursor-pointer dark:bg-slate-900/80 dark:border-slate-800 dark:text-slate-200 shadow-none"
        >
          <option value="ALL">Tất cả phân loại</option>
          <option value="INFO">Thông tin</option>
          <option value="PROMOTION">Ưu đãi</option>
          <option value="MAINTENANCE">Bảo trì</option>
          <option value="IMPORTANT">Quan trọng</option>
        </select>

        <select
          value={placementFilter}
          aria-label="Lọc theo vị trí"
          onChange={(e) => onPlacementChange(e.target.value)}
          className="form-field bg-slate-50 border border-slate-200 px-2.5 text-xs text-slate-700 font-medium transition-colors cursor-pointer dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
        >
          <option value="ALL">Tất cả vị trí</option>
          <option value="BAR">{PLACEMENT_LABELS.BAR}</option>
          <option value="CENTER">{PLACEMENT_LABELS.CENTER}</option>
          <option value="MODAL">{PLACEMENT_LABELS.MODAL}</option>
        </select>

        <span className="text-xs text-slate-500 font-medium dark:text-slate-400 ml-1">
          {isBusy ? (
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
  );
}

export function AnnouncementsDesktopTable({
  items,
  page,
  limit,
  totalCount,
  onPageChange,
  onPreview,
  onEdit,
  onPublishDirect,
  onArchive,
}: {
  items: AdminAnnouncementDto[];
  page: number;
  limit: number;
  totalCount: number;
  onPageChange: (page: number) => void;
  onPreview: (item: AdminAnnouncementDto) => void;
  onEdit: (item: AdminAnnouncementDto) => void;
  onPublishDirect: (item: AdminAnnouncementDto) => void;
  onArchive: (item: AdminAnnouncementDto) => void;
}) {
  return (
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

                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <StatusBadge
                      tone={inferBadgeToneFromClasses(kindMeta.className)}
                      icon={<KindIcon className="w-3 h-3" />}
                      className="uppercase tracking-wider"
                    >
                      {kindMeta.label}
                    </StatusBadge>
                  </td>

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

                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <StatusBadge tone={inferBadgeToneFromClasses(stateMeta.className)}>
                      {stateMeta.label}
                    </StatusBadge>
                  </td>

                  <td className="px-4 py-3.5 whitespace-nowrap font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {item.priority}
                  </td>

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

                  <td className="px-4 py-3.5 whitespace-nowrap text-slate-500 text-[11px]">
                    <span className="font-mono text-slate-700 dark:text-slate-300 font-bold">
                      v{item.revision}
                    </span>
                  </td>

                  <td className="px-4 py-3.5 whitespace-nowrap text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onPreview(item)}
                        title="Xem trước giao diện"
                        className="control-icon-compact border border-slate-200 dark:border-slate-700 text-slate-600 hover:text-slate-900 hover:bg-slate-50 dark:text-slate-400 dark:hover:text-slate-200 transition-colors justify-center"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onEdit(item)}
                        title="Chỉnh sửa thông báo"
                        className="control-icon-compact border border-slate-200 dark:border-slate-700 text-slate-600 hover:text-slate-900 hover:bg-slate-50 dark:text-slate-400 dark:hover:text-slate-200 transition-colors justify-center"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>

                      {item.status === 'DRAFT' && (
                        <button
                          type="button"
                          onClick={() => onPublishDirect(item)}
                          title="Xuất bản ngay"
                          className="control-icon-compact bg-brand-50 border border-brand-200 text-brand-700 hover:bg-brand-100 transition-colors justify-center"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {item.status === 'PUBLISHED' && item.computedState === 'ACTIVE' && (
                        <button
                          type="button"
                          onClick={() => onArchive(item)}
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

      {totalCount > limit && (
        <div className="p-3 border-t border-slate-100 dark:border-slate-800">
          <TablePagination
            page={page}
            totalPages={Math.ceil(totalCount / limit)}
            totalCount={totalCount}
            onPageChange={onPageChange}
            variant="attached"
          />
        </div>
      )}
    </div>
  );
}

export function AnnouncementsMobileList({
  items,
  page,
  limit,
  totalCount,
  onPageChange,
  onPreview,
  onEdit,
  onPublishDirect,
  onArchive,
}: {
  items: AdminAnnouncementDto[];
  page: number;
  limit: number;
  totalCount: number;
  onPageChange: (page: number) => void;
  onPreview: (item: AdminAnnouncementDto) => void;
  onEdit: (item: AdminAnnouncementDto) => void;
  onPublishDirect: (item: AdminAnnouncementDto) => void;
  onArchive: (item: AdminAnnouncementDto) => void;
}) {
  return (
    <>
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

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onPreview(item)}
                  className="control flex-1 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Xem trước</span>
                </button>

                <button
                  type="button"
                  onClick={() => onEdit(item)}
                  className="control flex-1 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/60 hover:bg-brand-100 transition-colors border border-brand-200/50 dark:border-brand-900/50"
                >
                  <Edit className="w-3.5 h-3.5" />
                  <span>Sửa</span>
                </button>

                {item.status === 'DRAFT' && (
                  <button
                    type="button"
                    onClick={() => onPublishDirect(item)}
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
                    onClick={() => onArchive(item)}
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

      {totalCount > limit && (
        <div className="md:hidden">
          <TablePagination
            page={page}
            totalPages={Math.ceil(totalCount / limit)}
            totalCount={totalCount}
            onPageChange={onPageChange}
            variant="standalone"
          />
        </div>
      )}
    </>
  );
}
