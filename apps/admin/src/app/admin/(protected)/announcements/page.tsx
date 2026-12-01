'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { Plus, RefreshCw } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import {
  AnnouncementsDesktopTable,
  AnnouncementsFilterToolbar,
  AnnouncementsMobileList,
} from '@/components/announcements/announcements-list-sections';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { AnnouncementsAdminTableSkeleton } from '@/components/LoadingSkeleton';
import { PageHeader } from '@/components/PageHeader';
import { useAnnouncementsAdmin } from '@/lib/use-announcements-admin';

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

export default function AnnouncementsAdminPage() {
  const {
    items,
    totalCount,
    page,
    setPage,
    limit,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    kindFilter,
    setKindFilter,
    placementFilter,
    setPlacementFilter,
    isLoading,
    isFetching,
    error,
    drawerOpen,
    setDrawerOpen,
    editingItem,
    previewItem,
    setPreviewItem,
    archiveTarget,
    setArchiveTarget,
    isArchiving,
    fetchAnnouncements,
    handleArchive,
    handlePublishDirect,
    openCreateDrawer,
    openEditDrawer,
  } = useAnnouncementsAdmin();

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
                onClick={openCreateDrawer}
                className="control inline-flex items-center gap-1.5 px-3.5 bg-brand-500 hover:bg-brand-600 text-xs font-semibold text-white transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Tạo thông báo mới</span>
              </button>
            </div>
          }
        />

        <AnnouncementsFilterToolbar
          search={search}
          statusFilter={statusFilter}
          kindFilter={kindFilter}
          placementFilter={placementFilter}
          totalCount={totalCount}
          isBusy={isLoading || isFetching}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          onStatusChange={(val) => {
            setStatusFilter(val);
            setPage(1);
          }}
          onKindChange={(val) => {
            setKindFilter(val);
            setPage(1);
          }}
          onPlacementChange={(val) => {
            setPlacementFilter(val);
            setPage(1);
          }}
        />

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
            onAction={openCreateDrawer}
          />
        ) : (
          <div className="space-y-4">
            <AnnouncementsDesktopTable
              items={items}
              page={page}
              limit={limit}
              totalCount={totalCount}
              onPageChange={setPage}
              onPreview={setPreviewItem}
              onEdit={openEditDrawer}
              onPublishDirect={(item) => void handlePublishDirect(item)}
              onArchive={setArchiveTarget}
            />

            <AnnouncementsMobileList
              items={items}
              page={page}
              limit={limit}
              totalCount={totalCount}
              onPageChange={setPage}
              onPreview={setPreviewItem}
              onEdit={openEditDrawer}
              onPublishDirect={(item) => void handlePublishDirect(item)}
              onArchive={setArchiveTarget}
            />
          </div>
        )}
      </div>

      {drawerOpen && (
        <AnnouncementFormDrawer
          isOpen={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          initialData={editingItem}
          onSaved={() => void fetchAnnouncements()}
        />
      )}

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
